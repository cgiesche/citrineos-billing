import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayOf } from '../../src/server/billing/rules.ts'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, ApiRefusal, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp, timeZone } from '../support/app.ts'
import type { Browser } from '../support/browser.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { operatorMasterData } from '../support/operator.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

const dayMs = 24 * 60 * 60 * 1000

/**
 * The recorded CitrineOS with four more finished OCPP 1.6 Transactions of the
 * recorded Authorization, of 10 kWh each, one per day after the recorded one.
 * Their CitrineOS transaction ids are 71 to 74; the recorded one has 1.
 */
function testCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Record<
    string,
    unknown
  > & { startTime: string; endTime: string }
  const later = (time: string, days: number) =>
    new Date(new Date(time).getTime() + days * dayMs).toISOString()
  for (const days of [1, 2, 3, 4]) {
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

type Transaction = {
  id: string
  citrineosTransactionId: string
  condition: string
  customer: { id: string; name: string } | null
}
type Removal =
  | { kind: 'delete' }
  | {
      kind: 'archive'
      blockedBy: {
        drafts: { kind: string; id: string; period: { from: string; to: string } }[]
        transactions: { id: string; condition: string }[]
      }
    }
type Customer = {
  id: string
  customerNumber: number
  name: string
  street: string
  email: string | null
  archivedAt: string | null
  removal: Removal
  assignments: { id: string; validFrom: string; validTo: string | null }[]
}
type Listed = { id: string; name: string }
type PreCheck = { items: { kind: string }[]; drafts: number }

async function refusalOf(call: Promise<unknown>) {
  const error = await call.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  if (!(error instanceof ApiRefusal)) throw new Error('the API did not refuse')
  return error.message
}

describe('deleting, archiving and restoring a Customer', () => {
  const citrineos = testCitrineos()
  let t: TestApp
  let browser: Browser
  let api: Api
  let cardId: string

  const masterData = {
    kind: 'private',
    name: 'Erika Mustermann',
    street: 'Heidestraße 17',
    postalCode: '51147',
    city: 'Köln',
    country: 'DE',
    email: 'erika@example.test',
  }
  const everyDay = { from: citrineos.day(0), to: citrineos.day(4) }
  const transactions = () => api.query<Transaction[]>('transactions.list')
  const copyOf = async (citrineosTransactionId: string) => {
    const copy = (await transactions()).find(
      (each) => each.citrineosTransactionId === citrineosTransactionId,
    )
    if (!copy) throw new Error(`no Transaction ${citrineosTransactionId}`)
    return copy
  }
  const conditions = async () =>
    Object.fromEntries(
      (await transactions()).map((each) => [each.citrineosTransactionId, each.condition]),
    )
  const customer = (id: string) => api.query<Customer>('customers.get', { id })
  const customers = (input?: { archived?: boolean; search?: string }) =>
    api.query<Listed[]>('customers.list', input)
  const draftOfDays = async (customerId: string, from: number, to = from) =>
    (
      await api.mutate<{ id: string }>('invoices.createDraft', {
        customerId,
        period: { from: citrineos.day(from), to: citrineos.day(to) },
      })
    ).id
  const issuedOfDays = async (customerId: string, from: number, to = from) => {
    const id = await draftOfDays(customerId, from, to)
    await api.mutate('invoices.issue', { id })
    return id
  }
  /** The pre-check of the five days, and its item on Archived Customers alone. */
  const preCheck = async () => {
    const check = await api.query<PreCheck>('invoicingRun.preCheck', { period: everyDay })
    return { ...check, items: check.items.filter((item) => item.kind === 'ofArchivedCustomer') }
  }
  const storedPdf = (id: string) =>
    t.app.inject({
      method: 'GET',
      url: `/files/invoices/${id}/invoice.pdf`,
      cookies: browser.cookies(),
    })

  beforeAll(async () => {
    // The clock of the test stands at 1 March 2027.
    t = await startTestApp({ citrineos: citrineos.reader })
    t.provider.signInAs(erika)
    browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)

    await api.mutate('sync.run')
    await api.mutate(
      'operator.save',
      operatorMasterData({ iban: 'DE89 3704 0044 0532 0130 00', bic: 'COBADEFFXXX' }),
    )
    const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
    cardId = authorizations.find((each) => each.label === 'Testkarte Blau')?.id as string
    await api.mutate('priceVersions.create', { validFrom: citrineos.day(0), energyPrice: '0.5' })
  })
  afterAll(() => t.stop())

  describe('a Customer who never received a document', () => {
    let anton: string

    it('can be deleted, and not archived', async () => {
      anton = (
        await api.mutate<{ id: string }>('customers.create', { ...masterData, name: 'Anton Alt' })
      ).id
      await api.mutate('assignments.create', { customerId: anton, authorizationId: cardId })
      await draftOfDays(anton, 1)

      expect(await customer(anton)).toMatchObject({
        customerNumber: 10001,
        removal: { kind: 'delete' },
      })
      expect(await refusalOf(api.mutate('customers.archive', { id: anton }))).toBe(
        'customerWithoutIssuedDocuments',
      )
      expect(await conditions()).toMatchObject({ '1': 'uninvoiced', '71': 'onDraft' })
    })

    it('goes with its Assignments and its Drafts, and its Transactions are Unassigned Transactions again', async () => {
      await api.mutate('customers.delete', { id: anton })

      expect(await refusalOf(customer(anton))).toBe('notFound')
      expect(await customers()).toEqual([])
      expect(await customers({ archived: true })).toEqual([])
      expect(await api.query('invoices.list')).toEqual([])
      expect(await conditions()).toMatchObject({
        '1': 'unassigned',
        '71': 'unassigned',
        '72': 'unassigned',
        '73': 'unassigned',
        '74': 'unassigned',
      })
      const { rows } = await t.database.pool.query('SELECT count(*)::int AS n FROM assignments')
      expect(rows[0].n).toBe(0)
    })

    it('leaves its Customer Number unused', async () => {
      const next = await api.mutate<{ customerNumber: number }>('customers.create', {
        ...masterData,
        name: 'Nora Neu',
      })

      expect(next.customerNumber).toBe(10002)
    })
  })

  describe('a Customer with issued documents', () => {
    let id: string
    let first: string
    let second: string
    let draft: string

    beforeAll(async () => {
      id = (await api.mutate<{ id: string }>('customers.create', masterData)).id
      await api.mutate('assignments.create', { customerId: id, authorizationId: cardId })
      first = await issuedOfDays(id, 1)
      draft = await draftOfDays(id, 2)
    })

    it('cannot be deleted, only archived', async () => {
      expect(await refusalOf(api.mutate('customers.delete', { id }))).toBe(
        'customerHasIssuedDocuments',
      )
      expect((await customer(id)).removal.kind).toBe('archive')
    })

    it('is not archived while it has a Draft or an open Transaction, and the refusal lists them', async () => {
      expect(await refusalOf(api.mutate('customers.archive', { id }))).toBe(
        'customerArchiveBlocked',
      )

      const { removal, archivedAt } = await customer(id)
      expect(archivedAt).toBeNull()
      expect(removal).toMatchObject({
        kind: 'archive',
        blockedBy: {
          drafts: [
            {
              kind: 'invoice',
              id: draft,
              period: { from: citrineos.day(2), to: citrineos.day(2) },
            },
          ],
        },
      })
      const open = removal.kind === 'archive' ? removal.blockedBy.transactions : []
      expect(open.map((each) => each.condition)).toEqual(['uninvoiced', 'uninvoiced', 'uninvoiced'])
      expect(new Set(open.map((each) => each.id))).toEqual(
        new Set([(await copyOf('1')).id, (await copyOf('73')).id, (await copyOf('74')).id]),
      )
    })

    it('is archived once each is billed or dismissed, which ends its Assignments', async () => {
      await api.mutate('invoices.issue', { id: draft })
      second = await issuedOfDays(id, 3, 4)
      await api.mutate('transactions.dismiss', { id: (await copyOf('1')).id, reason: 'Testladung' })
      expect((await customer(id)).removal).toEqual({
        kind: 'archive',
        blockedBy: { drafts: [], transactions: [] },
      })

      await api.mutate('customers.archive', { id })

      const archived = await customer(id)
      expect(archived.archivedAt).toBe('2027-03-01T08:00:00.000Z')
      // The archiving day is the last day of each Assignment.
      expect(archived.assignments).toMatchObject([
        { validFrom: citrineos.day(0), validTo: '2027-03-01' },
      ])
      expect(await refusalOf(api.mutate('customers.archive', { id }))).toBe('customerArchived')
    })

    it('keeps its master data as it was: nothing is anonymised', async () => {
      expect(await customer(id)).toMatchObject({
        name: 'Erika Mustermann',
        street: 'Heidestraße 17',
        email: 'erika@example.test',
        customerNumber: 10003,
      })
    })

    it('is hidden from the list of Customers, and found among the Archived Customers', async () => {
      expect((await customers()).map((each) => each.name)).toEqual(['Nora Neu'])
      expect((await customers({ search: 'Erika' })).map((each) => each.name)).toEqual([])
      expect((await customers({ archived: true })).map((each) => each.name)).toEqual([
        'Erika Mustermann',
      ])
    })

    it('gets no Assignment and no Draft', async () => {
      expect(
        await refusalOf(
          api.mutate('assignments.create', {
            customerId: id,
            authorizationId: cardId,
            validFrom: '2027-03-02',
          }),
        ),
      ).toBe('customerArchived')
      const [assignment] = (await customer(id)).assignments
      expect(
        await refusalOf(
          api.mutate('assignments.update', {
            id: assignment?.id,
            validFrom: citrineos.day(0),
            validTo: null,
          }),
        ),
      ).toBe('customerArchived')
      expect(
        await refusalOf(api.mutate('invoices.createDraft', { customerId: id, period: everyDay })),
      ).toBe('customerArchived')
    })

    it('keeps its issued documents readable and downloadable', async () => {
      expect(await api.query('invoices.get', { id: first })).toMatchObject({
        state: 'issued',
        customer: { name: 'Erika Mustermann' },
      })
      expect(await api.query('invoices.list', { customerId: id })).toHaveLength(3)
      const pdf = await storedPdf(first)
      expect(pdf.statusCode).toBe(200)
      expect(pdf.rawPayload.subarray(0, 5).toString()).toBe('%PDF-')
    })

    describe('whose document is cancelled afterwards', () => {
      it('can still have an Invoice cancelled, which releases the Transactions to an Archived Customer', async () => {
        await api.mutate('invoices.cancel', { id: second, reason: 'Falscher Tarif' })

        expect(await api.query('invoices.get', { id: second })).toMatchObject({
          state: 'cancelled',
        })
        expect(await conditions()).toMatchObject({
          '1': 'dismissed',
          '71': 'onIssuedDocument',
          '72': 'onIssuedDocument',
          '73': 'ofArchivedCustomer',
          '74': 'ofArchivedCustomer',
        })
        expect((await copyOf('73')).customer).toEqual({ id, name: 'Erika Mustermann' })
        expect(
          (await api.query<Transaction[]>('transactions.list', { condition: 'ofArchivedCustomer' }))
            .map((each) => each.citrineosTransactionId)
            .sort(),
        ).toEqual(['73', '74'])
      })

      it('is named by the pre-check, and gets nothing created by the Invoicing run', async () => {
        const check = await preCheck()
        expect(check.items).toEqual([
          {
            kind: 'ofArchivedCustomer',
            transactions: 2,
            customers: [{ id, name: 'Erika Mustermann' }],
          },
        ])
        expect(check.drafts).toBe(0)

        expect(await api.mutate('invoicingRun.createDrafts', { period: everyDay })).toEqual({
          created: 0,
        })
        expect(await api.query('invoicingRun.drafts')).toEqual([])
        expect(
          await refusalOf(api.mutate('invoices.createDraft', { customerId: id, period: everyDay })),
        ).toBe('customerArchived')
      })

      it('has one option in dismissing the Transaction', async () => {
        await api.mutate('transactions.dismiss', {
          id: (await copyOf('73')).id,
          reason: 'Kulanz nach Storno',
        })

        expect(await conditions()).toMatchObject({ '73': 'dismissed', '74': 'ofArchivedCustomer' })
        expect((await preCheck()).items).toMatchObject([
          { kind: 'ofArchivedCustomer', transactions: 1 },
        ])
      })

      it('has the other in restoring the Customer, whose ended Assignments stay ended', async () => {
        expect(
          await refusalOf(api.mutate('customers.restore', { id: (await customers())[0]?.id })),
        ).toBe('customerNotArchived')

        await api.mutate('customers.restore', { id })

        const restored = await customer(id)
        expect(restored.archivedAt).toBeNull()
        expect(restored.assignments).toMatchObject([
          { validFrom: citrineos.day(0), validTo: '2027-03-01' },
        ])
        expect((await customers()).map((each) => each.name)).toEqual([
          'Nora Neu',
          'Erika Mustermann',
        ])
        expect(await customers({ archived: true })).toEqual([])
        expect(await conditions()).toMatchObject({ '73': 'dismissed', '74': 'uninvoiced' })
        expect((await preCheck()).items).toEqual([])
        expect(await api.mutate('invoicingRun.createDrafts', { period: everyDay })).toEqual({
          created: 1,
        })
      })
    })
  })
})

describe('an Archived Customer with a Charging Receipt', () => {
  let t: TestApp
  let api: Api
  let customerId: string
  let assignmentId: string
  let receipt: string

  const december = { from: '2026-12-01', to: '2026-12-31' }

  beforeAll(async () => {
    // The recorded OCPP 1.6 Transaction, moved to 11 December 2026; the clock stands at 20 January 2027.
    const tables = recordedTables('2.1.0')
    const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Record<
      string,
      unknown
    >
    recorded.startTime = '2026-12-11T03:13:16.000Z'
    recorded.endTime = '2026-12-11T04:43:16.000Z'
    t = await startTestApp({
      citrineos: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
      startAt: new Date('2027-01-20T08:00:00Z'),
    })
    t.provider.signInAs(erika)
    const browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)
    await api.mutate('sync.run')
    await api.mutate('operator.save', operatorMasterData())
    ;({ id: customerId } = await api.mutate<{ id: string }>('customers.create', {
      kind: 'private',
      name: 'Erika Mustermann',
      street: 'Heidestraße 17',
      postalCode: '51147',
      city: 'Köln',
      country: 'DE',
      defaultBillingMode: 'receiptOnly',
    }))
    const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
    ;({ id: assignmentId } = await api.mutate<{ id: string }>('assignments.create', {
      customerId,
      authorizationId: authorizations.find((each) => each.label === 'Testkarte Blau')?.id,
      validFrom: '2026-11-01',
      costBasis: { method: 'strompreispauschale' },
      vehicleReference: 'K-EM 1234 E',
    }))
    const { ids } = await api.mutate<{ ids: string[] }>('chargingReceipts.createDrafts', {
      assignmentId,
      period: december,
    })
    receipt = ids[0] as string
    await api.mutate('chargingReceipts.issue', { id: receipt })
    await api.mutate('customers.archive', { id: customerId })
  })
  afterAll(() => t.stop())

  it('can still have it withdrawn, which releases the Transaction to an Archived Customer', async () => {
    await api.mutate('chargingReceipts.withdraw', { id: receipt, reason: 'Falsches Kennzeichen' })

    expect(await api.query('chargingReceipts.get', { id: receipt })).toMatchObject({
      state: 'withdrawn',
    })
    const [transaction] = await api.query<Transaction[]>('transactions.list', {
      condition: 'ofArchivedCustomer',
    })
    expect(transaction).toMatchObject({
      citrineosTransactionId: '1',
      customer: { id: customerId },
    })
  })

  it('gets no Charging Receipt Draft, by hand or by the Invoicing run', async () => {
    expect(
      await refusalOf(
        api.mutate('chargingReceipts.createDrafts', { assignmentId, period: december }),
      ),
    ).toBe('customerArchived')
    const check = await api.query<PreCheck>('invoicingRun.preCheck', { period: december })
    expect(check.items).toContainEqual({
      kind: 'ofArchivedCustomer',
      transactions: 1,
      customers: [{ id: customerId, name: 'Erika Mustermann' }],
    })
    expect(check.drafts).toBe(0)
    expect(await api.mutate('invoicingRun.createDrafts', { period: december })).toEqual({
      created: 0,
    })
  })

  it('gets one again once it is restored', async () => {
    await api.mutate('customers.restore', { id: customerId })

    expect(await api.mutate('invoicingRun.createDrafts', { period: december })).toEqual({
      created: 1,
    })
  })
})
