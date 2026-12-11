import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayOf } from '../../src/server/billing/rules.ts'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, ApiRefusal, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp, timeZone } from '../support/app.ts'
import type { Browser } from '../support/browser.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { operatorMasterData } from '../support/operator.ts'
import { entriesOf, rowsOf } from '../support/zip.ts'

const account = (subject: string, name: string) => ({
  subject,
  name,
  email: `${subject}@example.test`,
  claims: { [accessClaim.name]: [accessClaim.value] },
})
const erika = account('erika', 'Erika Mustermann')
const max = account('max', 'Max Beispiel')
const nina = account('nina', 'Nina Niemals')

const dayMs = 24 * 60 * 60 * 1000

/**
 * The recorded CitrineOS, whose OCPP 1.6 Transaction started on 11 December
 * 2026, and of its Transactions only that one, with five more finished Transactions of the recorded Authorization,
 * of 10 kWh each, one per day after it. Their CitrineOS transaction ids are
 * 71 to 75; the recorded one has 1.
 */
function testCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Record<
    string,
    unknown
  > & { startTime: string; endTime: string }
  // The Transactions of the simulated OCPP 2.0.1 Station are left out.
  tables.Transactions.splice(0, tables.Transactions.length, recorded)
  const later = (time: string, days: number) =>
    new Date(new Date(time).getTime() + days * dayMs).toISOString()
  for (const days of [1, 2, 3, 4, 5]) {
    tables.Transactions.push({
      ...recorded,
      id: 70 + days,
      transactionId: String(70 + days),
      startTime: later(recorded.startTime, days),
      endTime: later(recorded.endTime, days),
      totalKwh: 10,
      StartTransaction: { meterStart: 1_500_000 + days * 10_000 },
      StopTransaction: { meterStop: 1_510_000 + days * 10_000, idTokenValue: null },
    })
  }
  return {
    reader: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
    /** The start day of the Transaction `days` after the recorded one. */
    day: (days: number) => dayOf(new Date(later(recorded.startTime, days)), timeZone),
  }
}

type Transaction = { id: string; citrineosTransactionId: string; condition: string }
type PurgeList = {
  documents: {
    id: string
    kind: string
    number: string
    issuedOn: string
    retainedUntil: string
    customerNumber: number
    customerName: string
    together: { id: string; number: string }[]
  }[]
  transactions: { id: string; condition: string }[]
  assignments: { id: string; customerName: string; validFrom: string; validTo: string }[]
  exemptions: { id: string; validFrom: string; validTo: string }[]
}
type User = { id: string; displayName: string; email: string | null; deletable: boolean }
type Invoice = { id: string; number: string; kind: string }

async function refusalOf(call: Promise<unknown>) {
  const error = await call.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  if (!(error instanceof ApiRefusal)) throw new Error('the API did not refuse')
  return error.message
}

type Selection = {
  documents: string[]
  transactions: string[]
  assignments: string[]
  exemptions: string[]
}
const nothing: Selection = { documents: [], transactions: [], assignments: [], exemptions: [] }

describe('Retention Periods, the retention horizon, the Purge and the User list', () => {
  const citrineos = testCitrineos()
  let t: TestApp
  let clock = new Date('2027-03-01T08:00:00Z')
  let browser: Browser
  let api: Api
  let maxBrowser: Browser
  let ninaBrowser: Browser

  let anna: string
  let carla: string
  let berndAssignment: string
  let exemption: string
  /** Carla's Charging Receipt, issued 2027. */
  let receipt: string
  /** Issued 2027 by Max, with a download Delivery of Max. */
  let invoiceA: Invoice
  /** Issued 2027, cancelled 2028. */
  let invoiceB: Invoice
  /** The Cancellation Invoice of B, issued 2028. */
  let cancellationC: Invoice
  /** Bills the Transaction of B again, issued 2028. */
  let invoiceD: Invoice
  /** Issued 2028. */
  let invoiceE: Invoice

  const sql = async (text: string, values: unknown[] = []) =>
    (await t.database.pool.query(text, values)).rows
  const count = async (table: string) =>
    (await sql(`SELECT count(*)::int AS n FROM ${table}`))[0].n as number
  /** Moves the clock to a moment years later; Erika logs in again, her session has run out. */
  const goTo = async (moment: string) => {
    const next = new Date(moment)
    t.advanceClock(next.getTime() - clock.getTime())
    clock = next
    t.provider.signInAs(erika)
    await browser.get('/auth/login')
  }
  const transactions = () => api.query<Transaction[]>('transactions.list')
  const copyOf = async (citrineosTransactionId: string) => {
    const copy = (await transactions()).find(
      (each) => each.citrineosTransactionId === citrineosTransactionId,
    )
    if (!copy) throw new Error(`no Transaction ${citrineosTransactionId}`)
    return copy.id
  }
  const copied = async () =>
    (await transactions()).map((each) => each.citrineosTransactionId).sort()
  const purgeList = () => api.query<PurgeList>('retention.purgeList')
  const purge = (selection: Partial<Selection>) =>
    api.mutate<Record<string, number>>('retention.purge', { ...nothing, ...selection })
  const users = () => api.query<User[]>('users.list')
  const invoice = (id: string, of = api) => of.query<Invoice>('invoices.get', { id })
  const issueInvoice = async (customerId: string, days: number, of = api) => {
    const period = { from: citrineos.day(days), to: citrineos.day(days) }
    const { id } = await of.mutate<{ id: string }>('invoices.createDraft', { customerId, period })
    await of.mutate('invoices.issue', { id })
    return invoice(id, of)
  }
  const exportOf = async (year: number) => {
    const response = await t.app.inject({
      method: 'GET',
      url: `/files/bookkeeping-export.zip?from=${year}-01-01&to=${year}-12-31`,
      cookies: browser.cookies(),
    })
    expect(response.statusCode).toBe(200)
    const files = entriesOf(response.rawPayload)
    return {
      files: [...files.keys()],
      table: (name: string) => rowsOf(files.get(name) as Buffer),
    }
  }

  beforeAll(async () => {
    t = await startTestApp({ citrineos: citrineos.reader, startAt: clock })
    t.provider.signInAs(erika)
    browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)

    await api.mutate('sync.run')
    await api.mutate('operator.save', operatorMasterData())
    await api.mutate('priceVersions.create', { validFrom: '2026-01-01', energyPrice: '0.5' })
    const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
    const cardId = authorizations.find((each) => each.label === 'Testkarte Blau')?.id as string
    const address = { street: 'Heidestraße 17', postalCode: '51147', city: 'Köln', country: 'DE' }
    const create = async (input: Record<string, unknown>) =>
      (
        await api.mutate<{ id: string }>(
          input.customerId ? 'assignments.create' : 'customers.create',
          input,
        )
      ).id

    // The card over time: Bernd in 2025, exempt in early 2026, Carla (receipt-only)
    // until the recorded Transaction, Anna from the day after.
    const bernd = await create({ kind: 'private', name: 'Bernd Früher', ...address })
    berndAssignment = await create({
      customerId: bernd,
      authorizationId: cardId,
      validFrom: '2025-01-01',
      validTo: '2025-12-31',
    })
    exemption = (
      await api.mutate<{ id: string }>('exemptions.create', {
        authorizationId: cardId,
        validFrom: '2026-01-01',
        validTo: '2026-06-30',
      })
    ).id
    carla = await create({
      kind: 'private',
      name: 'Carla Beleg',
      ...address,
      defaultBillingMode: 'receiptOnly',
    })
    const carlaAssignment = await create({
      customerId: carla,
      authorizationId: cardId,
      validFrom: '2026-11-01',
      validTo: citrineos.day(0),
      costBasis: { method: 'strompreispauschale' },
      vehicleReference: 'K-CB 1234 E',
    })
    anna = await create({ kind: 'private', name: 'Anna Beispiel', ...address })
    await create({ customerId: anna, authorizationId: cardId, validFrom: citrineos.day(1) })

    // 2027. Erika issues Carla's Charging Receipt and Invoice B; Max issues
    // Invoice A, downloads it and dismisses a Transaction; Nina only logs in.
    const drafts = await api.mutate<{ ids: string[] }>('chargingReceipts.createDrafts', {
      assignmentId: carlaAssignment,
      period: { from: '2026-12-01', to: '2026-12-31' },
    })
    receipt = drafts.ids[0] as string
    await api.mutate('chargingReceipts.issue', { id: receipt })

    t.provider.signInAs(max)
    maxBrowser = t.openBrowser()
    await maxBrowser.get('/auth/login')
    const maxApi = apiOf(t.app, maxBrowser)
    invoiceA = await issueInvoice(anna, 1, maxApi)
    const downloaded = await t.app.inject({
      method: 'GET',
      url: `/files/invoices/${invoiceA.id}/invoice.pdf?download`,
      cookies: maxBrowser.cookies(),
    })
    expect(downloaded.statusCode).toBe(200)
    await maxApi.mutate('transactions.dismiss', { id: await copyOf('75'), reason: 'Testladung' })

    t.provider.signInAs(nina)
    ninaBrowser = t.openBrowser()
    await ninaBrowser.get('/auth/login')

    invoiceB = await issueInvoice(anna, 2)

    // 2028. B is cancelled and its Transaction billed again; both Customers are archived.
    await goTo('2028-02-01T08:00:00Z')
    await api.mutate('invoices.cancel', { id: invoiceB.id, reason: 'Falscher Preis' })
    const all = await api.query<{ id: string; kind: string }[]>('invoices.list')
    cancellationC = await invoice(all.find((each) => each.kind === 'cancellationInvoice')?.id ?? '')
    invoiceD = await issueInvoice(anna, 2)
    invoiceE = await issueInvoice(anna, 3)
    await api.mutate('transactions.dismiss', { id: await copyOf('74'), reason: 'Kulanz' })
    await api.mutate('customers.archive', { id: anna })
    await api.mutate('customers.archive', { id: carla })
  })
  afterAll(() => t.stop())

  describe('the User list', () => {
    it('shows every User, and which of them no recorded act names', async () => {
      expect(await users()).toMatchObject([
        { displayName: 'Erika Mustermann', email: 'erika@example.test', deletable: false },
        { displayName: 'Max Beispiel', deletable: false },
        { displayName: 'Nina Niemals', deletable: true },
      ])
    })

    it('lets any User delete a User who never performed a recorded act, whose session ends', async () => {
      const all = await users()
      const idOf = (name: string) => all.find((each) => each.displayName === name)?.id

      await api.mutate('users.delete', { id: idOf('Nina Niemals') })

      expect((await users()).map((each) => each.displayName)).toEqual([
        'Erika Mustermann',
        'Max Beispiel',
      ])
      await expect(apiOf(t.app, ninaBrowser).query('users.list')).rejects.toMatchObject({
        code: 'UNAUTHORIZED',
      })
    })

    it('refuses to delete a User a recorded act names', async () => {
      const maxId = (await users()).find((each) => each.displayName === 'Max Beispiel')?.id

      expect(await refusalOf(api.mutate('users.delete', { id: maxId }))).toBe('userHasActs')
      expect(await count('users')).toBe(2)
    })
  })

  describe('the retention horizon', () => {
    it('is 3 years by default, and decides from when on the sync copies', async () => {
      expect(await api.query('retention.horizon')).toEqual({
        years: 3,
        defaultYears: 3,
        // The Retention Period of a Charging Receipt.
        longestYears: 6,
        syncFrom: '2025-01-01',
      })
    })

    it('keeps everything off the Purge list until it is reached', async () => {
      await goTo('2029-12-31T12:00:00Z')

      expect(await purgeList()).toMatchObject({ documents: [], transactions: [] })
    })

    it('makes Dismissed Transactions on no document purgeable, and ended Assignments and Exemptions nothing refers to', async () => {
      await goTo('2030-01-02T08:00:00Z')

      const list = await purgeList()
      expect(list.documents).toEqual([])
      expect(list.transactions).toEqual([
        expect.objectContaining({ id: await copyOf('74'), condition: 'dismissed' }),
        expect.objectContaining({ id: await copyOf('75'), condition: 'dismissed' }),
      ])
      // Carla's and Anna's Assignments hold Transactions; Bernd's of 2025 holds none.
      expect(list.assignments).toEqual([
        {
          id: berndAssignment,
          customerName: 'Bernd Früher',
          label: 'Testkarte Blau',
          validFrom: '2025-01-01',
          validTo: '2025-12-31',
        },
      ])
      expect(list.exemptions).toEqual([
        { id: exemption, label: 'Testkarte Blau', validFrom: '2026-01-01', validTo: '2026-06-30' },
      ])
    })

    it('is one number the Operator sets', async () => {
      await api.mutate('retention.setHorizon', { years: 4 })

      expect(await api.query('retention.horizon')).toMatchObject({
        years: 4,
        syncFrom: '2026-01-01',
      })
      const list = await purgeList()
      expect(list.transactions).toEqual([])
      expect(list.exemptions).toEqual([])
      expect(list.assignments.map((each) => each.id)).toEqual([berndAssignment])

      await expect(api.mutate('retention.setHorizon', { years: -1 })).rejects.toThrow()
      await api.mutate('retention.setHorizon', { years: 3 })
    })
  })

  describe('the retention horizon and the Retention Periods', () => {
    const override = (value: number) =>
      api.mutate<{ id: string }>('referenceValues.createOverride', {
        series: 'retentionChargingReceipt',
        validFrom: '2030-01-01',
        value,
        reason: 'Test',
      })

    it('is never longer than the shortest Retention Period, so that no purged Transaction is copied back', async () => {
      expect(await refusalOf(api.mutate('retention.setHorizon', { years: 7 }))).toBe(
        'horizonBeyondRetentionPeriod',
      )
      expect(await api.query('retention.horizon')).toMatchObject({ years: 3 })

      await api.mutate('retention.setHorizon', { years: 6 })
      expect(await api.query('retention.horizon')).toMatchObject({ years: 6 })
    })

    it('refuses an Override that would leave a Retention Period below it', async () => {
      expect(await refusalOf(override(5))).toBe('retentionPeriodBelowHorizon')

      const values =
        await api.query<{ key: string; overrides: unknown[] }[]>('referenceValues.list')
      expect(values.find((each) => each.key === 'retentionChargingReceipt')?.overrides).toEqual([])
    })

    it('refuses to remove an Override it rests on', async () => {
      const { id } = await override(9)
      await api.mutate('retention.setHorizon', { years: 8 })

      expect(await refusalOf(api.mutate('referenceValues.removeOverride', { id }))).toBe(
        'retentionPeriodBelowHorizon',
      )

      await api.mutate('retention.setHorizon', { years: 3 })
      await api.mutate('referenceValues.removeOverride', { id })
      expect(await api.query('retention.horizon')).toMatchObject({ years: 3, longestYears: 6 })
    })
  })

  describe('the Retention Period of a Charging Receipt', () => {
    it('ends 6 years after the end of the year of Issue, 2 years before that of an Invoice', async () => {
      await goTo('2033-12-31T12:00:00Z')
      expect((await purgeList()).documents).toEqual([])

      await goTo('2034-01-02T08:00:00Z')
      expect((await purgeList()).documents).toEqual([
        {
          id: receipt,
          kind: 'chargingReceipt',
          number: 'LB-2027-0001',
          issuedOn: '2027-03-01',
          retainedUntil: '2033-12-31',
          customerNumber: 10002,
          customerName: 'Carla Beleg',
          together: [],
        },
      ])
    })

    it('can be overridden', async () => {
      await api.mutate('referenceValues.createOverride', {
        series: 'retentionChargingReceipt',
        validFrom: '2034-01-01',
        value: 7,
        reason: 'Offene Betriebsprüfung',
      })
      expect((await purgeList()).documents).toEqual([])

      const values =
        await api.query<{ key: string; overrides: { id: string; removedAt: string | null }[] }[]>(
          'referenceValues.list',
        )
      const override = values
        .find((each) => each.key === 'retentionChargingReceipt')
        ?.overrides.find((each) => each.removedAt === null)
      await api.mutate('referenceValues.removeOverride', { id: override?.id })
      expect((await purgeList()).documents.map((each) => each.number)).toEqual(['LB-2027-0001'])
    })
  })

  describe('a Purge', () => {
    it('has removed nothing before a User confirms it', async () => {
      expect(await count('charging_receipts')).toBe(1)
      expect(await count('document_stubs')).toBe(0)
      expect(await copied()).toEqual(['1', '71', '72', '73', '74', '75'])
    })

    it('is refused as a whole for anything that is not on the Purge list', async () => {
      expect(await refusalOf(purge({ documents: [receipt, invoiceA.id] }))).toBe('notPurgeable')
      expect(await refusalOf(purge({ transactions: [await copyOf('71')] }))).toBe('notPurgeable')
      expect(await count('charging_receipts')).toBe(1)
    })

    it('removes what the User selected, and only that', async () => {
      const result = await purge({
        documents: [receipt],
        transactions: [await copyOf('75')],
        assignments: [berndAssignment],
        exemptions: [exemption],
      })

      expect(result).toEqual({
        documents: 1,
        transactions: 2,
        assignments: 1,
        exemptions: 1,
        customers: 1,
      })
      // The Transaction of the Charging Receipt went with it; the one not selected stays.
      expect(await copied()).toEqual(['71', '72', '73', '74'])
      expect(await count('charging_receipts')).toBe(0)
      expect(await count('charging_receipt_lines')).toBe(0)
      expect(await count('exemptions')).toBe(0)
      expect((await purgeList()).transactions.map((each) => each.id)).toEqual([await copyOf('74')])
    })

    it('leaves exactly the stub of the document', async () => {
      const erikaId = (await users()).find((each) => each.displayName === 'Erika Mustermann')?.id

      expect(
        await sql(
          "SELECT id, number, kind, issued_on::text, customer_number, purged_by, purged_at, to_jsonb(document_stubs) - ARRAY['id', 'number', 'kind', 'issued_on', 'customer_number', 'purged_by', 'purged_at'] AS anything_else FROM document_stubs",
        ),
      ).toEqual([
        {
          id: receipt,
          number: 'LB-2027-0001',
          kind: 'chargingReceipt',
          issued_on: '2027-03-01',
          customer_number: 10002,
          purged_by: erikaId,
          purged_at: clock,
          anything_else: {},
        },
      ])
      const pdf = await t.app.inject({
        method: 'GET',
        url: `/files/charging-receipts/${receipt}/charging-receipt.pdf`,
        cookies: browser.cookies(),
      })
      expect(pdf.statusCode).toBe(404)
    })

    it('keeps a stub for good', async () => {
      await expect(sql('DELETE FROM document_stubs')).rejects.toThrow(/stub/)
      await expect(sql(`UPDATE document_stubs SET number = 'X'`)).rejects.toThrow(/stub/)
    })

    it('never lets a number format hand out the number of a purged document again', async () => {
      // `LB-2027` without year and counter 1 spells LB-2027-0001.
      expect(
        await refusalOf(
          api.mutate('numberRanges.save', {
            range: 'chargingReceipt',
            prefix: 'LB-2027',
            withYear: false,
            counterDigits: 4,
            nextCounter: 1,
          }),
        ),
      ).toBe('numberCouldRepeat')
    })

    it('deletes an Archived Customer with its last document', async () => {
      expect(await sql('SELECT name FROM customers ORDER BY customer_number')).toEqual([
        { name: 'Bernd Früher' },
        { name: 'Anna Beispiel' },
      ])
      expect(await refusalOf(api.query('customers.get', { id: carla }))).toBe('notFound')
    })

    it('keeps the record of a User while another act still names it', async () => {
      // Max dismissed the purged Transaction, but he also issued Invoice A.
      expect((await users()).map((each) => each.displayName)).toEqual([
        'Erika Mustermann',
        'Max Beispiel',
      ])
    })

    it('is not undone by the sync, which ignores Transactions older than the horizon', async () => {
      expect(await api.mutate('sync.run')).toMatchObject({ transactions: 0 })

      expect(await copied()).toEqual(['71', '72', '73', '74'])
    })

    it('still refuses every other way of deleting an issued document', async () => {
      await expect(sql('DELETE FROM invoices WHERE id = $1', [invoiceA.id])).rejects.toThrow(
        /issued Invoice/,
      )
      await expect(sql('DELETE FROM deliveries')).rejects.toThrow(/Delivery/)
      await expect(sql('DELETE FROM dismissals')).rejects.toThrow(/dismissal/)
    })
  })

  describe('an Invoice and its Cancellation Invoice', () => {
    it('expire each by their own year of Issue', async () => {
      await goTo('2035-12-31T12:00:00Z')
      expect((await purgeList()).documents).toEqual([])

      await goTo('2036-01-02T08:00:00Z')
      expect((await purgeList()).documents).toMatchObject([
        { id: invoiceA.id, kind: 'invoice', retainedUntil: '2035-12-31', customerNumber: 10003 },
        { id: invoiceB.id, kind: 'invoice', retainedUntil: '2035-12-31', together: [] },
      ])
    })

    it('keep the Transaction for as long as one of them remains', async () => {
      expect(await refusalOf(purge({ documents: [cancellationC.id] }))).toBe('notPurgeable')

      expect(await purge({ documents: [invoiceA.id, invoiceB.id] })).toMatchObject({
        documents: 2,
        // Of Invoice A alone: the Cancellation Invoice and Invoice D still name that of B.
        transactions: 1,
        customers: 0,
      })

      expect(await copied()).toEqual(['72', '73', '74'])
      expect(await count('deliveries')).toBe(0)
      expect(
        (await api.query<Invoice[]>('invoices.list')).map((each) => each.number).sort(),
      ).toEqual([cancellationC.number, invoiceD.number, invoiceE.number].sort())
    })

    it('delete the record of a User with the last act that named it', async () => {
      // Max issued Invoice A and downloaded it; nothing names him any more.
      expect((await users()).map((each) => each.displayName)).toEqual(['Erika Mustermann'])
    })

    it('appear in the Bookkeeping Export as rows with number, kind, date of Issue and Customer Number only', async () => {
      const of2027 = await exportOf(2027)

      expect(of2027.table('purged_documents.csv')).toEqual([
        {
          number: 'LB-2027-0001',
          kind: 'chargingReceipt',
          issue_date: '2027-03-01',
          customer_number: '10002',
        },
        {
          number: invoiceA.number,
          kind: 'invoice',
          issue_date: '2027-03-01',
          customer_number: '10003',
        },
        {
          number: invoiceB.number,
          kind: 'invoice',
          issue_date: '2027-03-01',
          customer_number: '10003',
        },
      ])
      expect(of2027.table('invoices.csv')).toEqual([])
      expect(of2027.table('charging_receipts.csv')).toEqual([])
      expect(of2027.files.filter((name) => name.endsWith('.pdf'))).toEqual([])
    })

    it('still name each other in the export once the Invoice is purged', async () => {
      const of2028 = await exportOf(2028)

      expect(of2028.table('purged_documents.csv')).toEqual([])
      expect(of2028.table('invoices.csv')).toMatchObject([
        { number: cancellationC.number, cancels_number: invoiceB.number },
        { number: invoiceD.number },
        { number: invoiceE.number },
      ])
      expect(of2028.table('invoice_lines.csv')).toHaveLength(3)
    })

    it('can only go before the Invoice that bills their Transaction again, or with it', async () => {
      await goTo('2037-01-02T08:00:00Z')

      const list = await purgeList()
      expect(list.documents.map(({ id, together }) => ({ id, together }))).toEqual([
        { id: cancellationC.id, together: [] },
        {
          id: invoiceD.id,
          together: [{ id: cancellationC.id, number: cancellationC.number }],
        },
        { id: invoiceE.id, together: [] },
      ])
      expect(await refusalOf(purge({ documents: [invoiceD.id] }))).toBe('purgeLeavesDocumentBehind')
      expect(await count('invoices')).toBe(3)
    })

    it('take the Archived Customer and the last Transactions with the last document', async () => {
      const result = await purge({
        documents: list3(),
        transactions: [await copyOf('74')],
      })

      expect(result).toMatchObject({ documents: 3, transactions: 3, customers: 1 })
      expect(await copied()).toEqual([])
      expect(await sql('SELECT name FROM customers')).toEqual([{ name: 'Bernd Früher' }])
      expect(await count('assignments')).toBe(0)
      expect(await count('dismissals')).toBe(0)
      expect(await count('invoices')).toBe(0)
      expect(await count('invoice_lines')).toBe(0)
      expect(await count('document_stubs')).toBe(6)
      expect(await purgeList()).toEqual(nothing)
    })

    it('keep the record of the User who purged: the Purge is an act that names it', async () => {
      const [erikaRecord] = await users()

      expect(erikaRecord).toMatchObject({ displayName: 'Erika Mustermann', deletable: false })
      expect(await refusalOf(api.mutate('users.delete', { id: erikaRecord?.id }))).toBe(
        'userHasActs',
      )
    })
  })

  const list3 = () => [cancellationC.id, invoiceD.id, invoiceE.id]
})
