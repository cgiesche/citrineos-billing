import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp } from '../support/app.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { fictional } from '../support/fictional-jurisdiction.ts'
import { operatorMasterData } from '../support/operator.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

type Row = Record<string, unknown>

/**
 * The recorded CitrineOS with its OCPP 1.6 Transaction of the card named
 * "Testkarte Blau" moved to 11 December 2026 (7.250 kWh), and more of that
 * card: 10 October 2026 (4 kWh), 10 November 2026 (4 kWh), 20 December 2026
 * (20 kWh), 15 January 2027 (10 kWh) and 16 January 2027 without an end
 * reading. The other recorded card charges 10 kWh on 5 December 2026.
 */
function winterCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Row
  recorded.startTime = '2026-12-11T03:13:16.000Z'
  recorded.endTime = '2026-12-11T04:43:16.000Z'
  tables.Transactions.splice(0, tables.Transactions.length, recorded)
  const charge = (id: number, card: 1 | 2, day: string, meterStartWh: number, wh: number) => {
    const row: Row = {
      ...recorded,
      id,
      authorizationId: card,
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
  charge(68, 1, '2026-10-10', 1_300_000, 4_000)
  charge(69, 1, '2026-11-10', 1_400_000, 4_000)
  const december = charge(70, 1, '2026-12-20', 1_507_250, 20_000)
  charge(71, 1, '2027-01-15', 1_527_250, 10_000)
  charge(72, 1, '2027-01-16', 1_537_250, 5_000).StopTransaction = null
  charge(80, 2, '2026-12-05', 2_000_000, 10_000)
  return {
    reader: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
    /** CitrineOS holds another end reading and total for the Transaction of 20 December. */
    correctDecember(kwh: number) {
      december.totalKwh = kwh
      december.StopTransaction = { meterStop: 1_507_250 + kwh * 1000, idTokenValue: null }
    },
  }
}

type Listed = {
  type: string
  id: string
  number: string
  status: string
  overdue: boolean
  issuedOn: string
  customerId: string
  customerName: string
  customerNumber: number
  period: { from: string; to: string }
  totalCents: number | null
  vehicleReference: string | null
  openDiscrepancies: number
}
type Overview = {
  counts: Record<string, number>
  recentlyIssued: Listed[]
}

const minute = 60 * 1000
const day = 24 * 60 * minute

/**
 * Under the fictional Jurisdiction: Anna is invoiced at 0.45 per kWh from 1
 * November 2026, Emil's card is receipt-only at the official price.
 *
 * On 20 January 2027, in this order: Invoice RE-2027-0001 (November, paid),
 * RE-2027-0002 (December, open), Charging Receipt LB-2027-0001 (December,
 * later withdrawn), RE-2027-0003 (January), which is cancelled by
 * RE-2027-0004. What is left as Drafts: the Invoice Draft of January and the
 * Charging Receipt Draft that replaces LB-2027-0001.
 */
describe('the Documents list and the Overview', () => {
  const citrineos = winterCitrineos()
  let t: TestApp
  let api: Api
  let anna: string
  let emil: string
  let decemberId: string
  let receiptOnlyId: string

  const figures = async (id: string) =>
    (await api.query<{ keyFigures: Row }>('customers.get', { id })).keyFigures
  const list = (filter?: string, customerId?: string) =>
    api.all<Listed>('documents.list', { filter, customerId })
  const numbers = async (filter?: string, customerId?: string) =>
    (await list(filter, customerId)).map((each) => each.number)
  const overview = () => api.query<Overview>('documents.overview')
  const issueInvoice = async (customerId: string, period: { from: string; to: string }) => {
    const { id } = await api.mutate<{ id: string }>('invoices.createDraft', { customerId, period })
    await api.mutate('invoices.issue', { id })
    t.advanceClock(minute)
    return id
  }

  beforeAll(async () => {
    t = await startTestApp({
      citrineos: citrineos.reader,
      startAt: new Date('2027-01-20T08:00:00Z'),
      jurisdiction: fictional,
    })
    t.provider.signInAs(erika)
    const browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)
    await api.mutate('sync.run')
    await api.mutate(
      'operator.save',
      operatorMasterData({ taxIdentifiers: { registryNumber: 'R-4711' } }),
    )
    await api.mutate('priceVersions.create', { validFrom: '2026-11-01', energyPrice: '0.45' })
    const customer = (name: string, change: Row = {}) =>
      api.mutate<{ id: string }>('customers.create', {
        kind: 'private',
        name,
        street: 'Heidestraße 17',
        postalCode: '51147',
        city: 'Köln',
        country: 'DE',
        ...change,
      })
    anna = (await customer('Anna Beispiel')).id
    emil = (await customer('Emil Beispiel', { defaultBillingMode: 'receiptOnly' })).id
    const cards = await api.all<{ id: string; label: string }>('authorizations.list')
    await api.mutate('assignments.create', {
      customerId: anna,
      authorizationId: cards.find((card) => card.label === 'Testkarte Blau')?.id,
      validFrom: '2026-11-01',
    })
    const { id: assignmentId } = await api.mutate<{ id: string }>('assignments.create', {
      customerId: emil,
      authorizationId: cards.find((card) => card.label !== 'Testkarte Blau')?.id,
      validFrom: '2026-11-01',
      costBasis: { method: 'officialPrice' },
      vehicleReference: 'K-EB 1234 E',
    })
    receiptOnlyId = assignmentId
    const receiptDraft = async () =>
      (
        await api.mutate<{ ids: string[] }>('chargingReceipts.createDrafts', {
          assignmentId,
          period: { from: '2026-12-01', to: '2026-12-31' },
        })
      ).ids[0] as string

    const novemberId = await issueInvoice(anna, { from: '2026-11-01', to: '2026-11-30' })
    decemberId = await issueInvoice(anna, { from: '2026-12-01', to: '2026-12-31' })
    const receiptId = await receiptDraft()
    await api.mutate('chargingReceipts.issue', { id: receiptId })
    t.advanceClock(minute)
    const january = { from: '2027-01-01', to: '2027-01-31' }
    const januaryId = await issueInvoice(anna, january)
    await api.mutate('invoices.cancel', { id: januaryId, reason: 'Falscher Zeitraum' })
    t.advanceClock(minute)
    await api.mutate('invoices.markPaid', { id: novemberId, paidOn: '2027-01-20', note: '' })
    await api.mutate('chargingReceipts.withdraw', { id: receiptId, reason: 'Falsches Fahrzeug' })
    await api.mutate('invoices.createDraft', { customerId: anna, period: january })
    await receiptDraft()
  })
  afterAll(() => t.stop())

  describe('the Documents list', () => {
    it('holds every issued document of both types, the latest issued first, and no Draft', async () => {
      expect(await numbers()).toEqual([
        'RE-2027-0004',
        'RE-2027-0003',
        'LB-2027-0001',
        'RE-2027-0002',
        'RE-2027-0001',
      ])
      expect(await numbers('all')).toEqual(await numbers())
    })

    it('says of each document what it is and where it stands', async () => {
      const all = await list()
      expect(all.map(({ number, type, status }) => [number, type, status])).toEqual([
        ['RE-2027-0004', 'cancellationInvoice', 'issued'],
        ['RE-2027-0003', 'invoice', 'cancelled'],
        ['LB-2027-0001', 'chargingReceipt', 'withdrawn'],
        ['RE-2027-0002', 'invoice', 'open'],
        ['RE-2027-0001', 'invoice', 'paid'],
      ])
      expect(all.find((each) => each.number === 'RE-2027-0002')).toMatchObject({
        id: decemberId,
        issuedOn: '2027-01-20',
        customerId: anna,
        customerName: 'Anna Beispiel',
        period: { from: '2026-12-01', to: '2026-12-31' },
        overdue: false,
        vehicleReference: null,
        openDiscrepancies: 0,
      })
      expect(all.find((each) => each.number === 'LB-2027-0001')).toMatchObject({
        customerId: emil,
        customerName: 'Emil Beispiel',
        vehicleReference: 'K-EB 1234 E',
        // 10 kWh at the official price of 0.25.
        totalCents: 250,
      })
    })

    it('filters by Invoices, which the Cancellation Invoices belong to', async () => {
      expect(await numbers('invoices')).toEqual([
        'RE-2027-0004',
        'RE-2027-0003',
        'RE-2027-0002',
        'RE-2027-0001',
      ])
    })

    it('filters by Charging Receipts', async () => {
      expect(await numbers('chargingReceipts')).toEqual(['LB-2027-0001'])
    })

    it('filters by open: the Invoices that are neither paid nor cancelled', async () => {
      expect(await numbers('open')).toEqual(['RE-2027-0002'])
    })

    it('lists the documents of one Customer', async () => {
      expect(await numbers('all', emil)).toEqual(['LB-2027-0001'])
      expect(await numbers('open', anna)).toEqual(['RE-2027-0002'])
      expect(await numbers('open', emil)).toEqual([])
    })

    it('lists the Drafts of a Customer first where they are asked for', async () => {
      const of = async (customerId: string, filter?: string) =>
        (await api.all<Listed>('documents.list', { customerId, withDrafts: true, filter })).map(
          ({ number, type, status }) => [number, type, status],
        )
      expect((await of(anna)).slice(0, 2)).toEqual([
        [null, 'invoice', 'draft'],
        ['RE-2027-0004', 'cancellationInvoice', 'issued'],
      ])
      expect(await of(emil)).toEqual([
        [null, 'chargingReceipt', 'draft'],
        ['LB-2027-0001', 'chargingReceipt', 'withdrawn'],
      ])
      // A Draft is not open: nobody owes anything yet.
      expect(await of(anna, 'open')).toEqual([['RE-2027-0002', 'invoice', 'open']])
    })

    it('searches the number and the Customer over both types', async () => {
      const found = async (search: string) =>
        (await api.all<Listed>('documents.list', { search })).map(({ number }) => number)
      expect(await found('lb-2027')).toEqual(['LB-2027-0001'])
      expect(await found('emil')).toEqual(['LB-2027-0001'])
      expect(await found('2027-0002')).toEqual(['RE-2027-0002'])
    })

    it('refuses a filter it does not know', async () => {
      await expect(list('paid')).rejects.toThrow()
    })
  })

  describe('the key figures of a Customer', () => {
    it('hold its current Assignments, what is open, and the document issued last', async () => {
      const [last] = await list('all', anna)
      const open = (await list('open', anna))[0]
      expect(await figures(anna)).toEqual({
        currentAssignments: 1,
        openInvoices: 1,
        overdueInvoices: 0,
        openCents: open?.totalCents,
        lastDocument: {
          type: 'cancellationInvoice',
          id: last?.id,
          number: 'RE-2027-0004',
          issuedOn: '2027-01-20',
        },
      })
      expect(open?.totalCents).toBeGreaterThan(0)
    })

    it('count a withdrawn Charging Receipt as a document, and nothing of it as open', async () => {
      expect(await figures(emil)).toMatchObject({
        currentAssignments: 1,
        openInvoices: 0,
        openCents: 0,
        lastDocument: { type: 'chargingReceipt', number: 'LB-2027-0001' },
      })
    })

    it('are empty for a new Customer', async () => {
      const { id } = await api.mutate<{ id: string }>('customers.create', {
        kind: 'business',
        name: 'Beispiel GmbH',
        street: '',
        postalCode: '',
        city: '',
        country: 'DE',
      })
      expect(await figures(id)).toEqual({
        currentAssignments: 0,
        openInvoices: 0,
        overdueInvoices: 0,
        openCents: 0,
        lastDocument: null,
      })
      await api.mutate('customers.delete', { id })
    })
  })

  describe('an Assignment on its own', () => {
    it('names its Customer, and cannot be deleted while a withdrawn Charging Receipt is kept', async () => {
      expect(await api.query('assignments.get', { id: receiptOnlyId })).toMatchObject({
        id: receiptOnlyId,
        customer: { id: emil, name: 'Emil Beispiel', archivedAt: null, bothPriceKinds: false },
        billingMode: 'receiptOnly',
        costBasis: { current: { method: 'officialPrice' } },
        lastIssuedDay: null,
        deletable: false,
      })
      await expect(api.mutate('assignments.delete', { id: receiptOnlyId })).rejects.toThrow(
        'assignmentOnIssuedInvoice',
      )
    })

    it('has Charging Receipts of its own, Drafts included', async () => {
      const receipts = (assignmentId: string) =>
        api.query<{ state: string }[]>('chargingReceipts.list', { assignmentId })
      expect((await receipts(receiptOnlyId)).map(({ state }) => state).sort()).toEqual([
        'draft',
        'withdrawn',
      ])
      expect(await receipts(anna)).toEqual([])
    })

    it('is refused where there is none', async () => {
      await expect(api.query('assignments.get', { id: anna })).rejects.toThrow('notFound')
    })
  })

  describe('the Overview', () => {
    it('counts what needs attention', async () => {
      expect((await overview()).counts).toEqual({
        // The Transaction of 10 October, before the Assignment began.
        unassignedTransactions: 1,
        // The Transaction of 16 January, without an end reading.
        heldTransactions: 1,
        // The Invoice Draft of January and the Charging Receipt Draft of December.
        draftsToReview: 2,
        openInvoices: 1,
        documentsToCheck: 0,
        transactionsOfArchivedCustomers: 0,
      })
    })

    it('shows the documents issued most recently, the latest first', async () => {
      const { recentlyIssued } = await overview()
      expect(recentlyIssued.map((each) => each.number)).toEqual([
        'RE-2027-0004',
        'RE-2027-0003',
        'LB-2027-0001',
        'RE-2027-0002',
        'RE-2027-0001',
      ])
    })
  })

  describe('with a Discrepancy on an issued Invoice', () => {
    let discrepancyId: string

    beforeAll(async () => {
      citrineos.correctDecember(21)
      await api.mutate('sync.run')
      const invoice = await api.query<{ discrepancies: { id: string }[] }>('invoices.get', {
        id: decemberId,
      })
      discrepancyId = invoice.discrepancies[0]?.id as string
    })

    it('filters by the documents to check, and counts them on the Overview', async () => {
      expect(await numbers('toCheck')).toEqual(['RE-2027-0002'])
      expect((await list('toCheck'))[0]?.openDiscrepancies).toBeGreaterThan(0)
      expect((await overview()).counts.documentsToCheck).toBe(1)
    })

    it('no longer lists nor counts the document once its Discrepancies are acknowledged', async () => {
      const invoice = await api.query<{ discrepancies: { id: string }[] }>('invoices.get', {
        id: decemberId,
      })
      expect(discrepancyId).toBeDefined()
      for (const { id } of invoice.discrepancies) {
        await api.mutate('discrepancies.acknowledge', { id })
      }

      expect(await numbers('toCheck')).toEqual([])
      expect((await overview()).counts.documentsToCheck).toBe(0)
    })
  })

  describe('once the payment term of the open Invoice has run out', () => {
    beforeAll(async () => {
      t.advanceClock(60 * day)
      t.provider.signInAs(erika)
      const browser = t.openBrowser()
      await browser.get('/auth/login')
      api = apiOf(t.app, browser)
    })

    it('says the open Invoice is overdue, and still counts it as open', async () => {
      expect(await list('open')).toMatchObject([{ number: 'RE-2027-0002', overdue: true }])
      expect((await overview()).counts.openInvoices).toBe(1)
      expect(await figures(anna)).toMatchObject({ openInvoices: 1, overdueInvoices: 1 })
    })
  })

  describe('with a Transaction of an Archived Customer', () => {
    beforeAll(async () => {
      // Emil's replacement is issued, Emil archived, and the replacement then withdrawn.
      const drafts = await api.query<{ id: string; state: string }[]>('chargingReceipts.list')
      const draftId = drafts.find((each) => each.state === 'draft')?.id as string
      await api.mutate('chargingReceipts.issue', { id: draftId })
      await api.mutate('customers.archive', { id: emil })
      await api.mutate('chargingReceipts.withdraw', { id: draftId, reason: 'Falscher Preis' })
    })

    it('counts it on the Overview', async () => {
      expect((await overview()).counts).toMatchObject({
        transactionsOfArchivedCustomers: 1,
        draftsToReview: 1,
      })
    })

    it('still lists the documents of the Archived Customer', async () => {
      expect(await numbers('chargingReceipts')).toEqual(['LB-2027-0002', 'LB-2027-0001'])
    })
  })
})
