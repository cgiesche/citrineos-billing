import { createHash } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { refusalToStart } from '../../src/server/instance.ts'
import { type Api, ApiRefusal, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp, timeZone } from '../support/app.ts'
import type { Browser } from '../support/browser.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { operatorMasterData } from '../support/operator.ts'
import { textOf } from '../support/pdf.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

type Row = Record<string, unknown>

/**
 * The recorded CitrineOS with its OCPP 1.6 Transaction moved to 11 December
 * 2026 (7.250 kWh), and more of the same Authorization: 10 November 2026 (4
 * kWh), 20 December 2026 (20 kWh), 15 January 2027 (10 kWh) and 16 January
 * 2027 (5 kWh). `charge` adds another, and the rows can be changed as
 * CitrineOS would change them.
 */
function winterCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Row
  recorded.startTime = '2026-12-11T03:13:16.000Z'
  recorded.endTime = '2026-12-11T04:43:16.000Z'
  const charge = (id: number, day: string, meterStartWh: number, wh: number) => {
    const row: Row = {
      ...recorded,
      id,
      transactionId: String(id),
      startTime: `${day}T10:00:00.000Z`,
      endTime: `${day}T12:00:00.000Z`,
      totalKwh: wh / 1000,
      StartTransaction: { meterStart: meterStartWh },
      StopTransaction: { meterStop: meterStartWh + wh, idTokenValue: null },
    }
    tables.Transactions.push(row)
    return row
  }
  return {
    reader: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
    charge,
    november: charge(69, '2026-11-10', 1_400_000, 4_000),
    december: charge(70, '2026-12-20', 1_507_250, 20_000),
    january: charge(71, '2027-01-15', 1_527_250, 10_000),
    january16: charge(72, '2027-01-16', 1_537_250, 5_000),
  }
}

type Line = {
  transactionId: string
  quantity: string | null
  unitPrice: string | null
  amountCents: number | null
  blockedBy: { reason: string; hold?: string } | null
}
type Receipt = {
  id: string
  state: string
  number: string | null
  period: { from: string; to: string }
  issuedOn: string | null
  issuedAt: string | null
  issuedBy: string | null
  pdfSha256: string | null
  language: string
  customer: { name: string; street: string; customerNumber: number }
  operator: Row
  vehicleReference: string
  employerName: string
  costBasis: {
    method: string
    statutory: { year: number; valueE4: number } | null
    householdPrices: { validFrom: string; priceE4: number }[]
  }
  lines: Line[]
  subtotals: { month: string; quantityWh: number; amountCents: number | null }[]
  totalCents: number | null
  issueBlockedBy: string[]
  missingReferenceValues: { series: string; year: number }[]
  refreshable: number
}
type Summary = {
  id: string
  state: string
  number: string | null
  blockedLine: boolean
  issueBlocked: boolean
  totalCents: number | null
}
type Transaction = { id: string; citrineosTransactionId: string; condition: string }

async function refusalOf(call: Promise<unknown>) {
  const error = await call.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  if (!(error instanceof ApiRefusal)) throw new Error('the API did not refuse')
  return error.message
}

const customerData = {
  kind: 'private',
  name: 'Erika Mustermann',
  street: 'Heidestraße 17',
  postalCode: '51147',
  city: 'Köln',
  country: 'DE',
  defaultBillingMode: 'receiptOnly',
}

const december = { from: '2026-12-01', to: '2026-12-31' }
const november = { from: '2026-11-01', to: '2026-11-30' }
const january = { from: '2027-01-01', to: '2027-01-31' }

describe('a Charging Receipt', () => {
  const citrineos = winterCitrineos()
  let t: TestApp
  let browser: Browser
  let api: Api
  let customerId: string
  let cardId: string
  let assignmentId: string

  const sql = (text: string, values: unknown[] = []) => t.database.pool.query(text, values)
  /** The copy of the CitrineOS Transaction with this id. */
  const transaction = async (citrineosTransactionId: string) =>
    (await api.query<Transaction[]>('transactions.list')).find(
      (copy) => copy.citrineosTransactionId === citrineosTransactionId,
    ) as Transaction
  const condition = async (id: string) => (await transaction(id)).condition
  const receipt = (id: string) => api.query<Receipt>('chargingReceipts.get', { id })
  const createDrafts = async (period: { from: string; to: string }) =>
    (await api.mutate<{ ids: string[] }>('chargingReceipts.createDrafts', { assignmentId, period }))
      .ids
  const createDraft = async (period: { from: string; to: string }) =>
    (await createDrafts(period))[0] as string
  const amounts = async (id: string) => (await receipt(id)).lines.map((line) => line.amountCents)
  const drafts = async () =>
    (await api.query<Summary[]>('chargingReceipts.list')).filter((each) => each.state === 'draft')
  const deleteDraft = (id: string) => api.mutate('chargingReceipts.deleteDraft', { id })
  const removeLine = async (id: string, citrineosTransactionId: string) =>
    api.mutate<{ draftDeleted: boolean }>('chargingReceipts.removeLine', {
      id,
      transactionId: (await transaction(citrineosTransactionId)).id,
    })
  const refresh = (id: string) => api.mutate<{ added: number }>('chargingReceipts.refresh', { id })
  const issue = (id: string) => api.mutate('chargingReceipts.issue', { id })
  const withdraw = (id: string) =>
    api.mutate('chargingReceipts.withdraw', { id, reason: 'Kostenbasis falsch' })
  const gone = async (id: string) => expect(await refusalOf(receipt(id))).toBe('notFound')
  const pdf = async (path: string) => {
    const response = await t.app.inject({ method: 'GET', url: path, cookies: browser.cookies() })
    return {
      status: response.statusCode,
      type: response.headers['content-type'],
      disposition: response.headers['content-disposition'],
      body: response.rawPayload,
    }
  }
  /** Sets the Cost Basis method of the Assignment from its start on, or from a later day. */
  const method = (name: string, validFrom: string | null = null) =>
    api.mutate('assignments.setCostBasisMethod', { id: assignmentId, validFrom, method: name })
  const householdPrice = (validFrom: string, price: string) =>
    api.mutate('assignments.setHouseholdPrice', { id: assignmentId, validFrom, price })
  /** A receipt-only Assignment of the card from 1 November 2026 on, valued by the household supplier price. */
  const assign = async () => {
    ;({ id: assignmentId } = await api.mutate<{ id: string }>('assignments.create', {
      customerId,
      authorizationId: cardId,
      validFrom: '2026-11-01',
      costBasis: { method: 'householdSupplierPrice', householdPrice: '0.3333' },
      vehicleReference: 'K-EM 1234 E',
      employerName: 'Beispiel AG',
      employerAddress: 'Werkstraße 5\n50667 Köln',
    }))
    await householdPrice('2026-12-15', '0.3555')
  }

  beforeAll(async () => {
    // 20 January 2027.
    t = await startTestApp({
      citrineos: citrineos.reader,
      startAt: new Date('2027-01-20T08:00:00Z'),
    })
    t.provider.signInAs(erika)
    browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)
    await api.mutate('sync.run')
    await api.mutate('operator.save', operatorMasterData())
    ;({ id: customerId } = await api.mutate<{ id: string }>('customers.create', customerData))
    const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
    cardId = authorizations.find((each) => each.label === 'Testkarte Blau')?.id as string
    await assign()
  })

  afterAll(() => t.stop())

  describe('Draft', () => {
    it('is created for one receipt-only Assignment and a Receipt Period, with the Unreceipted Transactions of the period', async () => {
      const ids = await createDrafts(december)

      expect(ids).toHaveLength(1)
      const draft = await receipt(ids[0] as string)
      expect(draft).toMatchObject({
        state: 'draft',
        number: null,
        issuedOn: null,
        issuedBy: null,
        pdfSha256: null,
        period: december,
        vehicleReference: 'K-EM 1234 E',
        employerName: 'Beispiel AG',
        customer: { name: 'Erika Mustermann', customerNumber: 10001 },
        issueBlockedBy: [],
        refreshable: 0,
      })
      // 7.250 kWh at 0.3333 and 20 kWh at 0.3555: gross, rounded per line, then summed.
      expect(draft.lines).toMatchObject([
        { quantity: '7.250', unitPrice: '0.3333', amountCents: 242, blockedBy: null },
        { quantity: '20.000', unitPrice: '0.3555', amountCents: 711, blockedBy: null },
      ])
      expect(draft.totalCents).toBe(953)
      expect(draft.costBasis).toEqual({
        method: 'householdSupplierPrice',
        statutory: null,
        householdPrices: [
          { validFrom: '2026-11-01', priceE4: 3333 },
          { validFrom: '2026-12-15', priceE4: 3555 },
        ],
      })
      expect(await condition('1')).toBe('onDraft')
      expect(await condition('70')).toBe('onDraft')
      expect(await condition('69')).toBe('unreceipted')
      await deleteDraft(draft.id)
      expect(await condition('1')).toBe('unreceipted')
    })

    it('has no payment status and no Tax Regime', async () => {
      const id = await createDraft(december)

      const draft = await receipt(id)
      expect(draft).not.toHaveProperty('payment')
      expect(draft).not.toHaveProperty('taxRegime')
      expect(draft).not.toHaveProperty('totals')
      expect(await refusalOf(api.mutate('invoices.markPaid', { id, paidOn: '2027-01-20' }))).toBe(
        'notFound',
      )
      await deleteDraft(id)
    })

    it('is refused without Unreceipted Transactions in the period, and for an Assignment that is not there', async () => {
      expect(
        await refusalOf(
          api.mutate('chargingReceipts.createDrafts', {
            assignmentId,
            period: { from: '2026-10-01', to: '2026-10-31' },
          }),
        ),
      ).toBe('noTransactionsForDraft')
      expect(
        await refusalOf(
          api.mutate('chargingReceipts.createDrafts', {
            assignmentId: '00000000-0000-4000-8000-000000000000',
            period: december,
          }),
        ),
      ).toBe('notFound')
      expect(await drafts()).toEqual([])
    })

    it('becomes two across the turn of a calendar year, each with the period cut there', async () => {
      const ids = await createDrafts({ from: '2026-12-01', to: '2027-01-31' })

      expect(ids).toHaveLength(2)
      const [old, next] = await Promise.all(ids.map(receipt))
      expect(old?.period).toEqual({ from: '2026-12-01', to: '2026-12-31' })
      expect(old?.lines.map((line) => line.amountCents)).toEqual([242, 711])
      expect(next?.period).toEqual({ from: '2027-01-01', to: '2027-01-31' })
      // 10 kWh and 5 kWh at 0.3555.
      expect(next?.lines.map((line) => line.amountCents)).toEqual([356, 178])
      for (const id of ids) await deleteDraft(id)
    })

    it('is one where only one side of the turn of the year has Unreceipted Transactions', async () => {
      const ids = await createDrafts({ from: '2026-12-25', to: '2027-01-31' })

      expect(ids).toHaveLength(1)
      expect((await receipt(ids[0] as string)).period).toEqual(january)
      await deleteDraft(ids[0] as string)
    })

    it('shows a subtotal per calendar month when its period covers several', async () => {
      const id = await createDraft({ from: '2026-11-01', to: '2026-12-31' })

      const draft = await receipt(id)
      // 4 kWh at 0.3333 in November.
      expect(draft.subtotals).toEqual([
        { month: '2026-11', quantityWh: 4_000, amountCents: 133 },
        { month: '2026-12', quantityWh: 27_250, amountCents: 953 },
      ])
      expect(draft.totalCents).toBe(1086)
      await deleteDraft(id)
    })
  })

  describe('Draft behaviour, as that of an Invoice Draft', () => {
    let id: string

    it('has a fixed set: a Transaction a later sync brings is not on it', async () => {
      id = await createDraft(december)

      // 2 kWh on 28 December.
      citrineos.charge(73, '2026-12-28', 1_542_250, 2_000)
      await api.mutate('sync.run')

      expect(await amounts(id)).toEqual([242, 711])
      expect(await condition('73')).toBe('unreceipted')
    })

    it('shows that Unreceipted Transactions of its period exist, and refresh pulls them in', async () => {
      expect((await receipt(id)).refreshable).toBe(1)

      expect(await refresh(id)).toEqual({ added: 1 })

      expect(await amounts(id)).toEqual([242, 711, 71])
      expect((await receipt(id)).refreshable).toBe(0)
      expect(await condition('73')).toBe('onDraft')
    })

    it('loses a Transaction a User removes, which is an Unreceipted Transaction again and returns on refresh', async () => {
      expect(await removeLine(id, '70')).toEqual({ draftDeleted: false })

      expect(await amounts(id)).toEqual([242, 71])
      expect(await condition('70')).toBe('unreceipted')

      expect(await refresh(id)).toEqual({ added: 1 })
      expect(await amounts(id)).toEqual([242, 711, 71])
    })

    it('loses a dismissed Transaction at once and without a warning, and gets it back only once it is restored', async () => {
      const { id: transactionId } = await transaction('70')
      await api.mutate('transactions.dismiss', { id: transactionId, reason: 'Kulanz' })

      expect(await amounts(id)).toEqual([242, 71])
      expect(await condition('70')).toBe('dismissed')
      expect(await refresh(id)).toEqual({ added: 0 })

      await api.mutate('transactions.restore', { id: transactionId })
      expect(await amounts(id)).toEqual([242, 71])
      expect(await refresh(id)).toEqual({ added: 1 })
      expect(await amounts(id)).toEqual([242, 711, 71])
    })

    it('loses the Transactions that a change of its Assignment leaves', async () => {
      // The Assignment ends on 15 December.
      await api.mutate('assignments.update', {
        id: assignmentId,
        validFrom: '2026-11-01',
        validTo: '2026-12-15',
      })

      expect(await amounts(id)).toEqual([242])
      expect(await condition('70')).toBe('unassigned')

      await api.mutate('assignments.update', { id: assignmentId, validFrom: '2026-11-01' })
      await refresh(id)
      expect(await amounts(id)).toEqual([242, 711, 71])
    })

    it('blocks the line of a Transaction a sync makes a Held Transaction, which keeps it from Issue', async () => {
      // CitrineOS now reports a total that contradicts the readings of 20 kWh.
      citrineos.december.totalKwh = 27

      await api.mutate('sync.run')

      const draft = await receipt(id)
      expect(draft.lines.map((line) => line.amountCents)).toEqual([242, null, 71])
      expect(draft.lines[1]).toMatchObject({
        quantity: null,
        blockedBy: { reason: 'held', hold: 'totalContradicts' },
      })
      expect(draft.totalCents).toBe(313)
      expect(draft.issueBlockedBy).toEqual(['blockedLine'])
      expect(await refusalOf(issue(id))).toBe('issueBlocked')
      expect(await drafts()).toMatchObject([{ id, blockedLine: true, issueBlocked: true }])
      expect(await condition('70')).toBe('onDraft')
    })

    it('unblocks the line by itself when a later sync brings consistent data', async () => {
      citrineos.december.totalKwh = 20

      await api.mutate('sync.run')

      expect(await amounts(id)).toEqual([242, 711, 71])
      expect((await receipt(id)).issueBlockedBy).toEqual([])
      expect(await drafts()).toMatchObject([{ id, blockedLine: false, issueBlocked: false }])
    })

    it('blocks the line of a Transaction that loses its Cost Basis value', async () => {
      // No household supplier price is valid before 15 December any more.
      await api.mutate('assignments.removeHouseholdPrice', {
        id: assignmentId,
        validFrom: '2026-11-01',
      })

      const draft = await receipt(id)
      expect(draft.lines.map((line) => line.amountCents)).toEqual([null, 711, 71])
      expect(draft.lines[0]).toMatchObject({ quantity: null, blockedBy: { reason: 'noPrice' } })
      expect(draft.issueBlockedBy).toEqual(['blockedLine'])
      expect(await refusalOf(issue(id))).toBe('issueBlocked')
    })

    it('can be issued again once a User removes the blocked line by hand, which no refresh picks up', async () => {
      expect(await removeLine(id, '1')).toEqual({ draftDeleted: false })

      const draft = await receipt(id)
      expect(draft.issueBlockedBy).toEqual([])
      expect(draft.refreshable).toBe(0)
      expect(await refresh(id)).toEqual({ added: 0 })

      await householdPrice('2026-11-01', '0.3333')
      expect(await refresh(id)).toEqual({ added: 1 })
      expect(await amounts(id)).toEqual([242, 711, 71])
    })

    it('loses a line whose quantity a sync drops to zero', async () => {
      const stop = citrineos.december.StopTransaction
      citrineos.december.StopTransaction = { meterStop: 1_507_250, idTokenValue: null }
      citrineos.december.totalKwh = 0

      await api.mutate('sync.run')

      expect(await amounts(id)).toEqual([242, 71])
      expect(await condition('70')).toBe('zeroQuantity')

      citrineos.december.StopTransaction = stop
      citrineos.december.totalKwh = 20
      await api.mutate('sync.run')
      await refresh(id)
      expect(await amounts(id)).toEqual([242, 711, 71])
    })

    it('follows the Cost Basis until Issue', async () => {
      await householdPrice('2026-11-01', '0.3000')

      // 7.250 kWh at 0.30.
      expect(await amounts(id)).toEqual([218, 711, 71])

      await householdPrice('2026-11-01', '0.3333')
      await method('quantityOnly')
      const draft = await receipt(id)
      expect(draft.lines.map(({ unitPrice, amountCents }) => [unitPrice, amountCents])).toEqual([
        [null, null],
        [null, null],
        [null, null],
      ])
      expect(draft.lines.map((line) => line.quantity)).toEqual(['7.250', '20.000', '2.000'])
      expect(draft.totalCents).toBeNull()
      expect(draft.issueBlockedBy).toEqual([])
      await method('householdSupplierPrice')
    })

    it('shows a preview: the real rendering with a watermark, made on demand and stored nowhere', async () => {
      const preview = await pdf(`/files/charging-receipts/${id}/preview.pdf`)

      expect(preview.status).toBe(200)
      expect(preview.type).toBe('application/pdf')
      expect(preview.disposition).toBe('inline; filename="Ladebeleg-Entwurf.pdf"')
      const text = await textOf(preview.body)
      expect(text).toContain('ENTWURF')
      expect(text).toContain('Ladebeleg')
      expect(text).toContain('Belegzeitraum 01.12.2026 – 31.12.2026')
      expect(text).toContain('Gesamtbetrag 10,24 €')
      expect(text).not.toContain('Belegnummer')
      const { rows } = await sql('SELECT pdf FROM charging_receipts WHERE id = $1', [id])
      expect(rows).toEqual([{ pdf: null }])
      expect((await pdf(`/files/charging-receipts/${id}/charging-receipt.pdf`)).status).toBe(404)
    })

    it('is listed in one request with everything else a page of the web UI asks for', async () => {
      // The path names each procedure, and a page with the Charging Receipts names many.
      const procedures =
        'session.me,sync.status,invoices.list,chargingReceipts.list,authorizations.list,tariffs.list,customers.list'
      const response = await t.app.inject({
        method: 'GET',
        url: `/trpc/${procedures}?batch=1&input=${encodeURIComponent('{}')}`,
        cookies: browser.cookies(),
      })

      expect(procedures.length).toBeGreaterThan(100)
      expect(response.statusCode).toBe(200)
      expect(response.json()).toHaveLength(7)
    })

    it('serves no preview without a session', async () => {
      const response = await t.app.inject({
        method: 'GET',
        url: `/files/charging-receipts/${id}/preview.pdf`,
      })

      expect(response.statusCode).toBe(401)
    })

    it('is deleted by a User, which frees its Transactions', async () => {
      await deleteDraft(id)

      await gone(id)
      expect(await drafts()).toEqual([])
      expect(await condition('1')).toBe('unreceipted')
    })
  })

  describe('a Draft that loses its last line', () => {
    /** A Draft that holds the Transaction of 10 November and nothing else. */
    const single = () => createDraft(november)

    it('is deleted when a User removes the line', async () => {
      const id = await single()

      expect(await removeLine(id, '69')).toEqual({ draftDeleted: true })

      await gone(id)
    })

    it('is deleted when the Transaction is dismissed', async () => {
      const id = await single()
      const { id: transactionId } = await transaction('69')

      await api.mutate('transactions.dismiss', { id: transactionId, reason: 'Kulanz' })

      await gone(id)
      await api.mutate('transactions.restore', { id: transactionId })
    })

    it('stays while it holds only a blocked line', async () => {
      const id = await single()
      await api.mutate('assignments.removeHouseholdPrice', {
        id: assignmentId,
        validFrom: '2026-11-01',
      })

      expect((await receipt(id)).lines).toMatchObject([{ blockedBy: { reason: 'noPrice' } }])

      await householdPrice('2026-11-01', '0.3333')
      await deleteDraft(id)
    })

    it('is deleted with its Assignment', async () => {
      const id = await single()

      await api.mutate('assignments.delete', { id: assignmentId })

      await gone(id)
      expect(await condition('69')).toBe('unassigned')
      await assign()
    })
  })

  describe('Issue is blocked, with the reason shown,', () => {
    let id: string
    const blockers = async () => (await receipt(id)).issueBlockedBy

    beforeAll(async () => {
      id = await createDraft(november)
    })
    afterAll(async () => {
      await deleteDraft(id)
    })

    it('while the Operator has no name', async () => {
      await api.mutate('operator.save', operatorMasterData({ companyName: '' }))

      expect(await blockers()).toEqual(['operatorName'])
      expect(await refusalOf(issue(id))).toBe('issueBlocked')
    })

    it('while the Operator has no address', async () => {
      await api.mutate('operator.save', operatorMasterData({ street: '', city: '' }))

      expect(await blockers()).toEqual(['operatorAddress'])
      expect(await refusalOf(issue(id))).toBe('issueBlocked')
    })

    it('not by a missing tax identifier, IBAN or payment term of the Operator', async () => {
      await api.mutate(
        'operator.save',
        operatorMasterData({
          taxIdentifiers: { steuernummer: '', ustIdNr: '' },
          paymentTermDays: null,
        }),
      )

      expect(await blockers()).toEqual([])
      await api.mutate('operator.save', operatorMasterData())
    })

    it('while the Customer has no name', async () => {
      await sql(`UPDATE customers SET name = '' WHERE id = $1`, [customerId])

      expect(await blockers()).toEqual(['customerName'])
      expect(await refusalOf(issue(id))).toBe('issueBlocked')
      await sql(`UPDATE customers SET name = 'Erika Mustermann' WHERE id = $1`, [customerId])
    })

    it('while the Assignment has no vehicle reference', async () => {
      await api.mutate('assignments.setReceiptDetails', {
        id: assignmentId,
        vehicleReference: '',
        employerName: 'Beispiel AG',
        employerAddress: '',
      })

      expect(await blockers()).toEqual(['vehicleReference'])
      expect(await refusalOf(issue(id))).toBe('issueBlocked')
      expect(await drafts()).toMatchObject([{ id, issueBlocked: true, blockedLine: false }])
    })

    it('not by a missing Customer address or employer', async () => {
      await api.mutate('assignments.setReceiptDetails', {
        id: assignmentId,
        vehicleReference: 'K-EM 1234 E',
        employerName: '',
        employerAddress: '',
      })
      await api.mutate('customers.update', {
        id: customerId,
        ...customerData,
        street: '',
        postalCode: '',
        city: '',
        country: '',
      })

      expect(await blockers()).toEqual([])

      await api.mutate('customers.update', { id: customerId, ...customerData })
      await api.mutate('assignments.setReceiptDetails', {
        id: assignmentId,
        vehicleReference: 'K-EM 1234 E',
        employerName: 'Beispiel AG',
        employerAddress: 'Werkstraße 5\n50667 Köln',
      })
    })

    it('while the Strompreispauschale has no value for the year: no other year stands in', async () => {
      await method('strompreispauschale')
      const { id: overrideId } = await api.mutate<{ id: string }>(
        'referenceValues.createOverride',
        {
          series: 'strompreispauschale',
          validFrom: '2027-01-01',
          value: 3200,
          reason: 'Wert für 2027 laut Steuerberatung, noch nicht ausgeliefert',
        },
      )
      const year = await createDraft(january)
      // 10 kWh and 5 kWh at 0.32.
      expect(await amounts(year)).toEqual([320, 160])
      expect((await receipt(year)).issueBlockedBy).toEqual([])

      // Germany ships 0.34 for 2026 and nothing for 2027.
      await api.mutate('referenceValues.removeOverride', { id: overrideId })

      const draft = await receipt(year)
      expect(draft.issueBlockedBy).toEqual(['blockedLine', 'referenceValueMissing'])
      expect(draft.missingReferenceValues).toMatchObject([
        { series: 'strompreispauschale', year: 2027 },
      ])
      expect(draft.lines).toMatchObject([
        { amountCents: null, blockedBy: { reason: 'noPrice' } },
        { amountCents: null, blockedBy: { reason: 'noPrice' } },
      ])
      expect(draft.costBasis).toEqual({
        method: 'strompreispauschale',
        statutory: null,
        householdPrices: [],
      })
      expect(await refusalOf(issue(year))).toBe('issueBlocked')
      // The preview of such a Draft is still there.
      expect((await pdf(`/files/charging-receipts/${year}/preview.pdf`)).status).toBe(200)
      await deleteDraft(year)
      await method('householdSupplierPrice')
    })
  })

  describe('Issue', () => {
    let id: string
    let issued: Receipt
    let original: Buffer

    it('assigns the next number of the Charging Receipt range, and records the User and the time', async () => {
      await method('strompreispauschale')
      id = await createDraft(december)

      await issue(id)

      issued = await receipt(id)
      expect(issued).toMatchObject({
        state: 'issued',
        number: 'LB-2027-0001',
        issuedOn: '2027-01-20',
        issuedAt: '2027-01-20T08:00:00.000Z',
        issuedBy: 'Erika Mustermann',
        language: 'de',
        issueBlockedBy: [],
        refreshable: 0,
      })
      // 0.34 per kWh in 2026: 7.250, 20 and 2 kWh.
      expect(issued.lines).toMatchObject([
        { quantity: '7.250', unitPrice: '0.3400', amountCents: 247, blockedBy: null },
        { quantity: '20.000', unitPrice: '0.3400', amountCents: 680, blockedBy: null },
        { quantity: '2.000', unitPrice: '0.3400', amountCents: 68, blockedBy: null },
      ])
      expect(issued.totalCents).toBe(995)
      expect(issued.costBasis).toEqual({
        method: 'strompreispauschale',
        statutory: { year: 2026, valueE4: 3400 },
        householdPrices: [],
      })
      expect(await condition('1')).toBe('onIssuedDocument')
      // The range of the Invoices is untouched.
      const ranges = await api.query<{ range: string; nextNumber: string }[]>('numberRanges.list')
      expect(ranges).toMatchObject([
        { range: 'invoice', nextNumber: 'RE-2027-0001' },
        { range: 'chargingReceipt', nextNumber: 'LB-2027-0002' },
      ])
    })

    it('stores the PDF with its hash', async () => {
      const stored = await pdf(`/files/charging-receipts/${id}/charging-receipt.pdf`)

      expect(stored.status).toBe(200)
      expect(stored.type).toBe('application/pdf')
      expect(stored.disposition).toBe('inline; filename="Ladebeleg-LB-2027-0001.pdf"')
      original = stored.body
      expect(createHash('sha256').update(original).digest('hex')).toBe(issued.pdfSha256)
      // No preview any more.
      expect((await pdf(`/files/charging-receipts/${id}/preview.pdf`)).status).toBe(404)
    })

    it('prints what a Charging Receipt holds, and nothing of an Invoice', async () => {
      const text = await textOf(original)

      expect(text).toContain('Ladebeleg')
      expect(text).toContain('Belegnummer LB-2027-0001')
      expect(text).toContain('Belegdatum 20.01.2027')
      expect(text).toContain('Kundennummer 10001')
      expect(text).toContain('Belegzeitraum 01.12.2026 – 31.12.2026')
      expect(text).toContain('Fahrzeug K-EM 1234 E')
      expect(text).toContain('Beispiel AG Werkstraße 5 50667 Köln')
      expect(text).toContain('Aussteller Ladepark Musterhof GmbH, Musterstraße 1')
      expect(text).toContain('Ladepark Musterhof GmbH')
      expect(text).toContain('Musterstraße 1')
      expect(text).toContain('Erika Mustermann')
      expect(text).toContain('Heidestraße 17')
      expect(text).toContain('Dieser Ladebeleg ist keine Rechnung im Sinne des § 14 UStG.')
      expect(text).toContain('Testkarte Blau 1.500,000 1.507,250 7,250 0,34 € 2,47 €')
      expect(text).toContain('Testkarte Blau 1.507,250 1.527,250 20,000 0,34 € 6,80 €')
      expect(text).toContain('Gesamtbetrag 9,95 €')
      expect(text).toContain(
        'Kostenbasis: Strompreispauschale 2026, 0,34 EUR je kWh (BMF-Schreiben vom 11. November 2025, BStBl 2025 I S. 1929).',
      )
      expect(text).toContain('Die Energiemengen ergeben sich aus der Differenz')
      expect(text).not.toContain('ENTWURF')
      // No tax number, no VAT rate or amount, no bank details, no payment block.
      expect(text).not.toContain('12/345/67890')
      expect(text).not.toContain('Steuernummer')
      expect(text).not.toMatch(/19\s?%/)
      expect(text).not.toMatch(/USt\b/)
      expect(text).not.toContain('IBAN')
      expect(text).not.toContain('Zahlbar')
      expect(text).not.toContain('Rechnungsnummer')
    })

    it('freezes everything: what changes afterwards changes nothing on it', async () => {
      await api.mutate('customers.update', {
        id: customerId,
        ...customerData,
        name: 'Erika Musterfrau',
        street: 'Neue Straße 1',
        documentLanguage: 'en',
      })
      await api.mutate('operator.save', operatorMasterData({ companyName: 'Anders GmbH' }))
      await api.mutate('assignments.setReceiptDetails', {
        id: assignmentId,
        vehicleReference: 'K-XY 99',
        employerName: 'Andere AG',
        employerAddress: '',
      })
      // The method of its year can no longer change; the household price always can.
      expect(await refusalOf(method('householdSupplierPrice'))).toBe('costBasisMethodBlocked')
      await householdPrice('2026-11-01', '0.5000')

      const after = await receipt(id)
      expect(after).toEqual(issued)
      expect(after).toMatchObject({
        language: 'de',
        customer: { name: 'Erika Mustermann', street: 'Heidestraße 17' },
        operator: { name: 'Ladepark Musterhof GmbH' },
        vehicleReference: 'K-EM 1234 E',
        employerName: 'Beispiel AG',
      })
      const again = await pdf(`/files/charging-receipts/${id}/charging-receipt.pdf`)
      expect(again.body.equals(original)).toBe(true)
      expect(await api.query<Summary[]>('chargingReceipts.list')).toMatchObject([
        { id, state: 'issued', number: 'LB-2027-0001', totalCents: 995, issueBlocked: false },
      ])
      await householdPrice('2026-11-01', '0.3333')
    })

    it('stores nothing of the Operator that a Charging Receipt never shows', async () => {
      expect(issued.operator).not.toHaveProperty('taxIdentifiers')
      expect(issued.operator).not.toHaveProperty('bank')
      const { rows } = await sql(
        `SELECT issuer, jurisdiction, time_zone, currency, overrides_used FROM charging_receipts WHERE id = $1`,
        [id],
      )
      expect(rows[0]).toMatchObject({
        jurisdiction: 'DE',
        time_zone: timeZone,
        currency: 'EUR',
        overrides_used: [],
      })
      expect(JSON.stringify(rows[0].issuer)).not.toContain('12/345/67890')
    })

    it('cannot be issued, refreshed, changed or deleted a second time', async () => {
      expect(await refusalOf(issue(id))).toBe('notADraft')
      expect(await refusalOf(refresh(id))).toBe('notADraft')
      expect(await refusalOf(removeLine(id, '1'))).toBe('notADraft')
      expect(await refusalOf(deleteDraft(id))).toBe('notADraft')
    })

    it('issues a Draft with quantity only, which has no price, no amount and no money total', async () => {
      // The method of 2026 is fixed by the Charging Receipt issued for it: from 2027 on.
      await method('quantityOnly', '2027-01-01')
      const quantities = await createDraft(january)

      await issue(quantities)

      const receiptOfQuantities = await receipt(quantities)
      expect(receiptOfQuantities).toMatchObject({
        state: 'issued',
        number: 'LB-2027-0002',
        totalCents: null,
        // The Customer's document language at Issue.
        language: 'en',
        costBasis: { method: 'quantityOnly', statutory: null, householdPrices: [] },
      })
      expect(receiptOfQuantities.lines).toMatchObject([
        { quantity: '10.000', unitPrice: null, amountCents: null, blockedBy: null },
        { quantity: '5.000', unitPrice: null, amountCents: null, blockedBy: null },
      ])
      const stored = await pdf(`/files/charging-receipts/${quantities}/charging-receipt.pdf`)
      expect(stored.disposition).toBe('inline; filename="Charging-Receipt-LB-2027-0002.pdf"')
      const text = await textOf(stored.body)
      expect(text).toContain('Charging Receipt')
      expect(text).toContain('Receipt number LB-2027-0002')
      expect(text).toContain(
        'This Charging Receipt states energy quantities only. Valuation is left to the employer.',
      )
      expect(text).toContain('Total quantity 15.000 kWh')
      expect(text).not.toContain('€')
      expect(text).not.toContain('Price per kWh')
      // Withdrawn, so that the method of 2027 can change again.
      await withdraw(quantities)
    })

    it('issues a Draft valued by the household supplier price, with every price of the period', async () => {
      await method('householdSupplierPrice', '2027-01-01')
      await householdPrice('2027-01-16', '0.3700')
      const household = await createDraft(january)

      await issue(household)

      const receiptOfHousehold = await receipt(household)
      // 10 kWh at 0.3555 and 5 kWh at 0.37.
      expect(receiptOfHousehold).toMatchObject({
        number: 'LB-2027-0003',
        totalCents: 541,
        costBasis: {
          method: 'householdSupplierPrice',
          statutory: null,
          householdPrices: [
            { validFrom: '2026-12-15', priceE4: 3555 },
            { validFrom: '2027-01-16', priceE4: 3700 },
          ],
        },
      })
      expect(receiptOfHousehold.lines.map((line) => line.amountCents)).toEqual([356, 185])
      const text = await textOf(
        (await pdf(`/files/charging-receipts/${household}/charging-receipt.pdf`)).body,
      )
      expect(text).toContain("Cost basis: the household's electricity price.")
      expect(text).toContain('from 15 Dec 2026: €0.3555 per kWh')
      expect(text).toContain('from 16 Jan 2027: €0.37 per kWh')
      expect(text).toContain('Total €5.41')
      await withdraw(household)
    })

    it('records which value came from an Override', async () => {
      // A further Transaction of January, valued by an Override of the Strompreispauschale.
      citrineos.charge(74, '2027-01-18', 1_544_250, 3_000)
      await api.mutate('sync.run')
      await api.mutate('assignments.setCostBasisMethod', {
        id: assignmentId,
        validFrom: '2027-01-01',
        method: 'strompreispauschale',
      })
      const { id: overrideId } = await api.mutate<{ id: string }>(
        'referenceValues.createOverride',
        {
          series: 'strompreispauschale',
          validFrom: '2027-01-01',
          value: 3200,
          reason: 'Wert für 2027 laut Steuerberatung, noch nicht ausgeliefert',
        },
      )
      const overridden = await createDraft(january)

      await issue(overridden)

      // 10, 5 and 3 kWh at 0.32.
      expect(await receipt(overridden)).toMatchObject({
        number: 'LB-2027-0004',
        totalCents: 576,
        costBasis: { method: 'strompreispauschale', statutory: { year: 2027, valueE4: 3200 } },
      })
      const { rows } = await sql(`SELECT overrides_used FROM charging_receipts WHERE id = $1`, [
        overridden,
      ])
      expect(rows[0].overrides_used).toEqual([
        { series: 'strompreispauschale', overrideId, value: 3200 },
      ])
    })
  })

  describe('an issued Charging Receipt', () => {
    it('keeps its Transactions as they were: a sync does not change them, and they cannot be dismissed', async () => {
      citrineos.december.totalKwh = 27
      await api.mutate('sync.run')

      expect(await condition('70')).toBe('onIssuedDocument')
      expect(
        await refusalOf(
          api.mutate('transactions.dismiss', {
            id: (await transaction('70')).id,
            reason: 'Kulanz',
          }),
        ),
      ).toBe('transactionOnIssuedDocument')
      citrineos.december.totalKwh = 20
    })

    it('keeps its Assignment: it cannot be deleted, nor end before the last issued Transaction', async () => {
      expect(await refusalOf(api.mutate('assignments.delete', { id: assignmentId }))).toBe(
        'assignmentOnIssuedInvoice',
      )
      expect(
        await refusalOf(
          api.mutate('assignments.update', {
            id: assignmentId,
            validFrom: '2026-11-01',
            validTo: '2026-12-31',
          }),
        ),
      ).toBe('assignmentLeavesIssuedTransaction')
    })

    it('keeps its number: the range refuses a format or start value that could repeat it', async () => {
      await expect(
        api.mutate('numberRanges.save', {
          range: 'chargingReceipt',
          prefix: 'LB',
          withYear: true,
          counterDigits: 4,
          nextCounter: 2,
        }),
      ).rejects.toThrow('numberCouldRepeat')
    })

    it('fixes the time zone and the Jurisdiction of the instance', async () => {
      expect(await refusalToStart(t.database.db, { timeZone, jurisdiction: 'DE' })).toBeUndefined()
      expect(
        await refusalToStart(t.database.db, { timeZone: 'America/New_York', jurisdiction: 'DE' }),
      ).toMatch(/TIME_ZONE/)
    })
  })

  describe('the database', () => {
    let draftId: string
    /** The Transaction of 28 December, on the issued Charging Receipt LB-2027-0001. */
    let issuedTransactionId: string
    /** A Transaction on no document. */
    let freeTransactionId: string

    beforeAll(async () => {
      issuedTransactionId = (await transaction('73')).id
      citrineos.charge(75, '2027-01-19', 1_547_250, 6_000)
      await api.mutate('sync.run')
      freeTransactionId = (await transaction('75')).id
      const { rows } = await sql(
        `INSERT INTO charging_receipts (assignment_id, period_from, period_to, created_at)
         VALUES ($1, '2027-01-01', '2027-01-31', now()) RETURNING id`,
        [assignmentId],
      )
      draftId = rows[0].id
    })

    it('refuses a Transaction on a second Charging Receipt that is a Draft or issued', async () => {
      await expect(
        sql(
          `INSERT INTO charging_receipt_lines (charging_receipt_id, transaction_id) VALUES ($1, $2)`,
          [draftId, issuedTransactionId],
        ),
      ).rejects.toThrow(/charging_receipt_lines_holds_transaction_key/)

      await sql(
        `INSERT INTO charging_receipt_lines (charging_receipt_id, transaction_id) VALUES ($1, $2)`,
        [draftId, freeTransactionId],
      )
      const other = await sql(
        `INSERT INTO charging_receipts (assignment_id, period_from, period_to, created_at)
         VALUES ($1, '2027-01-01', '2027-01-31', now()) RETURNING id`,
        [assignmentId],
      )
      await expect(
        sql(
          `INSERT INTO charging_receipt_lines (charging_receipt_id, transaction_id) VALUES ($1, $2)`,
          [other.rows[0].id, freeTransactionId],
        ),
      ).rejects.toThrow(/charging_receipt_lines_holds_transaction_key/)
      await sql(`DELETE FROM charging_receipts WHERE id = $1`, [other.rows[0].id])
    })

    it('refuses a Transaction of a Charging Receipt on an Invoice, Draft or issued', async () => {
      const invoice = await sql(
        `INSERT INTO invoices (customer_id, period_from, period_to, created_at)
         VALUES ($1, '2027-01-01', '2027-01-31', now()) RETURNING id`,
        [customerId],
      )
      for (const transactionId of [freeTransactionId, issuedTransactionId]) {
        await expect(
          sql(`INSERT INTO invoice_lines (invoice_id, transaction_id) VALUES ($1, $2)`, [
            invoice.rows[0].id,
            transactionId,
          ]),
        ).rejects.toThrow('a Transaction is on an Invoice or on a Charging Receipt, never both')
      }
      await sql(`DELETE FROM invoices WHERE id = $1`, [invoice.rows[0].id])
    })

    it('refuses a Transaction of an Invoice on a Charging Receipt', async () => {
      await sql(`DELETE FROM charging_receipt_lines WHERE charging_receipt_id = $1`, [draftId])
      const invoice = await sql(
        `INSERT INTO invoices (customer_id, period_from, period_to, created_at)
         VALUES ($1, '2027-01-01', '2027-01-31', now()) RETURNING id`,
        [customerId],
      )
      await sql(`INSERT INTO invoice_lines (invoice_id, transaction_id) VALUES ($1, $2)`, [
        invoice.rows[0].id,
        freeTransactionId,
      ])

      await expect(
        sql(
          `INSERT INTO charging_receipt_lines (charging_receipt_id, transaction_id) VALUES ($1, $2)`,
          [draftId, freeTransactionId],
        ),
      ).rejects.toThrow('a Transaction is on an Invoice or on a Charging Receipt, never both')
      // What the API makes of it: no Unreceipted Transaction is left for a Draft.
      expect(await condition('75')).toBe('onDraft')
      expect(
        await refusalOf(
          api.mutate('chargingReceipts.createDrafts', { assignmentId, period: january }),
        ),
      ).toBe('noTransactionsForDraft')

      await sql(`DELETE FROM invoices WHERE id = $1`, [invoice.rows[0].id])
      await sql(`DELETE FROM charging_receipts WHERE id = $1`, [draftId])
    })

    it('refuses a Charging Receipt for an invoiced Assignment, and one that is issued at once', async () => {
      const other = await api.mutate<{ id: string }>('customers.create', {
        ...customerData,
        name: 'Max Muster',
        defaultBillingMode: 'invoiced',
      })
      const invoiced = await sql(
        `INSERT INTO assignments (authorization_id, customer_id, billing_mode, valid_from, valid_to)
         VALUES ($1, $2, 'invoiced', '2020-01-01', '2020-01-31') RETURNING id`,
        [cardId, other.id],
      )

      await expect(
        sql(
          `INSERT INTO charging_receipts (assignment_id, period_from, period_to, created_at)
           VALUES ($1, '2020-01-01', '2020-01-31', now())`,
          [invoiced.rows[0].id],
        ),
      ).rejects.toThrow('a Charging Receipt covers a receipt-only Assignment')
      await expect(
        sql(
          `INSERT INTO charging_receipts (assignment_id, period_from, period_to, created_at, state)
           VALUES ($1, '2027-01-01', '2027-01-31', now(), 'issued')`,
          [assignmentId],
        ),
      ).rejects.toThrow()
      await sql(`DELETE FROM assignments WHERE id = $1`, [invoiced.rows[0].id])
    })

    it('never lets an issued Charging Receipt, its lines or its PDF change', async () => {
      const { rows } = await sql(`SELECT id FROM charging_receipts WHERE number = 'LB-2027-0001'`)
      const id = rows[0].id

      await expect(
        sql(`UPDATE charging_receipts SET pdf = '\\x00', pdf_sha256 = 'x' WHERE id = $1`, [id]),
      ).rejects.toThrow('an issued Charging Receipt cannot be changed')
      await expect(
        sql(`UPDATE charging_receipts SET total_cents = 1 WHERE id = $1`, [id]),
      ).rejects.toThrow('an issued Charging Receipt cannot be changed')
      await expect(sql(`DELETE FROM charging_receipts WHERE id = $1`, [id])).rejects.toThrow(
        'an issued Charging Receipt cannot be changed',
      )
      await expect(
        sql(`UPDATE charging_receipt_lines SET amount_cents = 1 WHERE charging_receipt_id = $1`, [
          id,
        ]),
      ).rejects.toThrow('the lines of an issued Charging Receipt cannot be changed')
      await expect(
        sql(`DELETE FROM charging_receipt_lines WHERE charging_receipt_id = $1`, [id]),
      ).rejects.toThrow('the lines of an issued Charging Receipt cannot be changed')
      await expect(
        sql(
          `INSERT INTO charging_receipt_lines (charging_receipt_id, transaction_id) VALUES ($1, $2)`,
          [id, freeTransactionId],
        ),
      ).rejects.toThrow('the lines of an issued Charging Receipt cannot be changed')
    })

    it('holds no payment status of a Charging Receipt', async () => {
      const { rows } = await sql(
        `SELECT column_name FROM information_schema.columns WHERE table_name = 'charging_receipts'`,
      )
      const columns = rows.map((row) => row.column_name)

      expect(columns).toContain('pdf_sha256')
      for (const absent of ['paid_on', 'payment_note', 'due_on', 'tax_regime', 'payment_term_days'])
        expect(columns).not.toContain(absent)
    })
  })
})
