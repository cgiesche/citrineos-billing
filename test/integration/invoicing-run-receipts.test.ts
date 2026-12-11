import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp } from '../support/app.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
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
 * card: 10 November 2026 (4 kWh), 20 December 2026 (20 kWh) and 15 January
 * 2027 (10 kWh). The other recorded card charges 10 kWh on 5 December 2026.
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
  charge(69, 1, '2026-11-10', 1_400_000, 4_000)
  charge(70, 1, '2026-12-20', 1_507_250, 20_000)
  charge(80, 2, '2026-12-05', 2_000_000, 10_000)
  return {
    reader: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
    january: charge(71, 1, '2027-01-15', 1_527_250, 10_000),
  }
}

type RunDraft = {
  kind: 'invoice' | 'chargingReceipt'
  id: string
  customerId: string
  customerName: string
  period: { from: string; to: string }
  totalCents: number | null
  vehicleReference: string | null
  issueBlocked: boolean
  blockedLine: boolean
}
type PreCheck = { items: Record<string, unknown>[]; drafts: number }
type Document = { state: string; number: string | null }

const winter = { from: '2026-11-01', to: '2027-01-31' }
const year2026 = { from: '2026-11-01', to: '2026-12-31' }
const january = { from: '2027-01-01', to: '2027-01-31' }

describe('the Invoicing run over Customers of both Billing Modes', () => {
  const citrineos = winterCitrineos()
  let t: TestApp
  let api: Api
  let anna: string
  let emil: string
  let assignmentId: string
  let stationId: string

  const preCheck = (period = winter) => api.query<PreCheck>('invoicingRun.preCheck', { period })
  const createDrafts = (period = winter) =>
    api.mutate<{ created: number }>('invoicingRun.createDrafts', { period })
  const drafts = () => api.query<RunDraft[]>('invoicingRun.drafts')
  const issueAll = () =>
    api.mutate<{ issued: string[]; skipped: string[] }>('invoicingRun.issueAll')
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

  beforeAll(async () => {
    // 20 January 2027.
    t = await startTestApp({
      citrineos: citrineos.reader,
      startAt: new Date('2027-01-20T08:00:00Z'),
    })
    t.provider.signInAs(erika)
    const browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)

    await api.mutate('sync.run')
    await api.mutate('operator.save', operatorMasterData({ iban: 'DE89370400440532013000' }))
    await api.mutate('priceVersions.create', { validFrom: '2026-11-01', energyPrice: '0.45' })
    // Anna is invoiced; Emil's card is valued by his household supplier price.
    anna = (await customer('Anna Beispiel')).id
    emil = (await customer('Emil Beispiel', { defaultBillingMode: 'receiptOnly' })).id
    const cards = await api.query<{ id: string; label: string }[]>('authorizations.list')
    const emilsCard = cards.find((card) => card.label === 'Testkarte Blau')
    const annasCard = cards.find((card) => card.label !== 'Testkarte Blau')
    await api.mutate('assignments.create', {
      customerId: anna,
      authorizationId: annasCard?.id,
      validFrom: '2026-11-01',
      label: 'Karte Anna',
    })
    ;({ id: assignmentId } = await api.mutate<{ id: string }>('assignments.create', {
      customerId: emil,
      authorizationId: emilsCard?.id,
      validFrom: '2026-11-01',
      costBasis: { method: 'householdSupplierPrice' },
      vehicleReference: 'K-EB 1234 E',
    }))
    // No household price in November: the Transaction of 10 November has no Cost Basis value.
    await api.mutate('assignments.setHouseholdPrice', {
      id: assignmentId,
      validFrom: '2026-12-01',
      price: '0.30',
    })
    const stations = await api.query<{ id: string; name: string }[]>('stations.list')
    stationId = stations.find((station) => station.name === 'SIM-16')?.id as string
  })
  afterAll(() => t.stop())

  describe('its pre-check', () => {
    it('lists Transactions without a Cost Basis value and Stations of Charging Receipt lines without a Metering Statement', async () => {
      expect(await preCheck()).toEqual({
        items: [
          {
            kind: 'noCostBasisValue',
            transactions: 1,
            customers: [{ id: emil, name: 'Emil Beispiel' }],
          },
          {
            kind: 'meteringStatement',
            stations: [{ name: 'SIM-16', meteringStatement: 'notStated' }],
          },
          {
            kind: 'receiptMeteringStatement',
            stations: [{ name: 'SIM-16', meteringStatement: 'notStated' }],
          },
        ],
        // Anna's Invoice Draft and Emil's Charging Receipt Drafts of 2026 and of 2027.
        drafts: 3,
      })
    })

    it('says nothing of a Charging Receipt line from a Station with a conformity-assessed meter', async () => {
      await api.mutate('stations.setMeteringStatement', {
        id: stationId,
        meteringStatement: 'conformityAssessedMeter',
      })

      expect((await preCheck()).items.map((item) => item.kind)).toEqual([
        'noCostBasisValue',
        'meteringStatement',
      ])
    })

    it('counts the Drafts of a period with receipt-only Transactions alone', async () => {
      expect(await preCheck(january)).toEqual({ items: [], drafts: 1 })
    })
  })

  describe('"Create Drafts for a period"', () => {
    it('creates one Invoice Draft per Customer and one Charging Receipt Draft per receipt-only Assignment, two across the turn of the year', async () => {
      expect(await createDrafts()).toEqual({ created: 3 })

      // One review list for both document types, in the order of the Customer Numbers.
      expect(await drafts()).toMatchObject([
        // 10 kWh at 0.45.
        {
          kind: 'invoice',
          customerId: anna,
          customerName: 'Anna Beispiel',
          period: winter,
          totalCents: 450,
          vehicleReference: null,
          issueBlocked: false,
        },
        // 7.25 and 20 kWh at 0.30; the Transaction of November has no value and stays off.
        {
          kind: 'chargingReceipt',
          customerId: emil,
          customerName: 'Emil Beispiel',
          period: year2026,
          totalCents: 818,
          vehicleReference: 'K-EB 1234 E',
          issueBlocked: false,
        },
        // 10 kWh at 0.30.
        {
          kind: 'chargingReceipt',
          customerId: emil,
          period: january,
          totalCents: 300,
          issueBlocked: false,
        },
      ])
    })

    it('gives no Assignment a second Draft for the same Receipt Period', async () => {
      expect((await preCheck()).drafts).toBe(0)
      expect(await createDrafts()).toEqual({ created: 0 })
      expect(await drafts()).toHaveLength(3)
    })

    it('creates the Charging Receipt Draft that is missing and leaves the one there is', async () => {
      const [, , ofJanuary] = await drafts()
      await api.mutate('chargingReceipts.deleteDraft', { id: ofJanuary?.id })

      expect((await preCheck()).drafts).toBe(1)
      expect(await createDrafts()).toEqual({ created: 1 })

      expect((await drafts()).map((draft) => [draft.kind, draft.period])).toEqual([
        ['invoice', winter],
        ['chargingReceipt', year2026],
        ['chargingReceipt', january],
      ])
    })
  })

  describe('"Issue all"', () => {
    it('issues every Draft of either type without missing data and skips the blocked one', async () => {
      // CitrineOS now reports a total that contradicts the readings of the Transaction of January.
      citrineos.january.totalKwh = 99
      await api.mutate('sync.run')
      const [invoice, of2026, ofJanuary] = (await drafts()) as [RunDraft, RunDraft, RunDraft]
      expect(ofJanuary).toMatchObject({ issueBlocked: true, blockedLine: true })

      expect(await issueAll()).toEqual({
        issued: [invoice.id, of2026.id],
        skipped: [ofJanuary.id],
      })

      expect(await api.query<Document>('invoices.get', { id: invoice.id })).toMatchObject({
        state: 'issued',
        number: expect.stringMatching(/\d/),
      })
      expect(await api.query<Document>('chargingReceipts.get', { id: of2026.id })).toMatchObject({
        state: 'issued',
        number: expect.stringMatching(/\d/),
      })
      expect(await api.query<Document>('chargingReceipts.get', { id: ofJanuary.id })).toMatchObject(
        { state: 'draft', number: null },
      )
      expect((await drafts()).map((draft) => draft.id)).toEqual([ofJanuary.id])
    })

    it('issues the skipped Charging Receipt Draft once the cause is fixed', async () => {
      citrineos.january.totalKwh = 10
      await api.mutate('sync.run')
      const [ofJanuary] = await drafts()

      expect(await issueAll()).toEqual({ issued: [ofJanuary?.id], skipped: [] })

      expect(await drafts()).toEqual([])
    })
  })

  it('still creates a Draft for one receipt-only Assignment with a free Receipt Period', async () => {
    await api.mutate('assignments.setHouseholdPrice', {
      id: assignmentId,
      validFrom: '2026-11-01',
      price: '0.25',
    })

    const { ids } = await api.mutate<{ ids: string[] }>('chargingReceipts.createDrafts', {
      assignmentId,
      period: { from: '2026-11-05', to: '2026-11-15' },
    })

    // 4 kWh at 0.25.
    expect(await drafts()).toMatchObject([
      {
        kind: 'chargingReceipt',
        id: ids[0],
        period: { from: '2026-11-05', to: '2026-11-15' },
        totalCents: 100,
      },
    ])
  })
})

describe('Drafts for a single Customer and a free period', () => {
  const citrineos = winterCitrineos()
  const december = { from: '2026-12-01', to: '2026-12-31' }
  let t: TestApp
  let api: Api
  let emil: string
  let both: string

  type Created = { drafts: { kind: 'invoice' | 'chargingReceipt'; id: string }[] }
  const createFor = (customerId: string, period = december) =>
    api.mutate<Created>('invoicingRun.createDraftsForCustomer', { customerId, period })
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

  beforeAll(async () => {
    t = await startTestApp({
      citrineos: citrineos.reader,
      startAt: new Date('2027-01-20T08:00:00Z'),
    })
    t.provider.signInAs(erika)
    const browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)

    await api.mutate('sync.run')
    await api.mutate('operator.save', operatorMasterData({ iban: 'DE89370400440532013000' }))
    await api.mutate('priceVersions.create', { validFrom: '2026-11-01', energyPrice: '0.45' })
    emil = (await customer('Emil Beispiel', { defaultBillingMode: 'receiptOnly' })).id
    both = (await customer('Berta Beispiel')).id
    const cards = await api.query<{ id: string; label: string }[]>('authorizations.list')
    const blue = cards.find((card) => card.label === 'Testkarte Blau')
    const other = cards.find((card) => card.label !== 'Testkarte Blau')
    // Berta has both cards in November, one invoiced and one receipt-only; the invoiced one she keeps.
    await api.mutate('assignments.create', {
      customerId: both,
      authorizationId: other?.id,
      validFrom: '2026-11-01',
    })
    await api.mutate('assignments.create', {
      customerId: both,
      authorizationId: blue?.id,
      billingMode: 'receiptOnly',
      validFrom: '2026-11-01',
      validTo: '2026-11-30',
      costBasis: { method: 'quantityOnly' },
    })
    await api.mutate('assignments.create', {
      customerId: emil,
      authorizationId: blue?.id,
      validFrom: '2026-12-01',
      costBasis: { method: 'quantityOnly' },
    })
  })
  afterAll(() => t.stop())

  const kindsInRun = async (customerId: string) =>
    (await api.query<RunDraft[]>('invoicingRun.drafts'))
      .filter((draft) => draft.customerId === customerId)
      .map((draft) => draft.kind)

  it('creates the Charging Receipt Draft of a receipt-only Customer', async () => {
    const { drafts } = await createFor(emil)
    expect(drafts.map((draft) => draft.kind)).toEqual(['chargingReceipt'])
    expect(await kindsInRun(emil)).toEqual(['chargingReceipt'])
  })

  it('creates both for a Customer with Assignments of both Billing Modes, the Invoice Draft first', async () => {
    const { drafts } = await createFor(both, year2026)
    expect(drafts.map((draft) => draft.kind)).toEqual(['invoice', 'chargingReceipt'])
  })

  it('gives a Transaction that became Unreceipted a Draft of its own, beside the Draft of the same Receipt Period', async () => {
    const [first] = (await api.query<RunDraft[]>('invoicingRun.drafts')).filter(
      (draft) => draft.customerId === emil,
    )
    const copies =
      await api.query<{ id: string; citrineosTransactionId: string }[]>('transactions.list')
    await api.mutate('chargingReceipts.removeLine', {
      id: first?.id,
      transactionId: copies.find((copy) => copy.citrineosTransactionId === '70')?.id,
    })

    const { drafts } = await createFor(emil)
    expect(drafts.map((draft) => draft.kind)).toEqual(['chargingReceipt'])
    expect(drafts[0]?.id).not.toBe(first?.id)
    expect(await kindsInRun(emil)).toEqual(['chargingReceipt', 'chargingReceipt'])
  })

  it('refuses when nothing of the Customer can reach a Draft of either type', async () => {
    await expect(createFor(emil)).rejects.toThrow('noTransactionsForDraft')
    await expect(createFor(both, year2026)).rejects.toThrow('noTransactionsForDraft')
  })
})
