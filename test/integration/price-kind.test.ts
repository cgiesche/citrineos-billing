import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp } from '../support/app.ts'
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
 * The recorded CitrineOS with two Transactions of one Authorization: 7.250
 * kWh on 11 December 2026, and 20 kWh that start on 31 December at 23:30 in
 * Berlin and end on 1 January at 01:10.
 */
function decemberCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Row
  recorded.startTime = '2026-12-11T03:13:16.000Z'
  recorded.endTime = '2026-12-11T04:43:16.000Z'
  tables.Transactions.push({
    ...recorded,
    id: 70,
    transactionId: '70',
    startTime: '2026-12-31T22:30:00.000Z',
    endTime: '2027-01-01T00:10:00.000Z',
    totalKwh: 20,
    StartTransaction: { meterStart: 1_507_250 },
    StopTransaction: { meterStop: 1_527_250, idTokenValue: null },
  })
  return citrineosAdapter(fakeHasura('2.1.0', tables).transport)
}

const december = { from: '2026-12-01', to: '2026-12-31' }

type Invoice = {
  id: string
  state: 'draft' | 'issued' | 'cancelled'
  period: { from: string; to: string }
  priceKind: 'gross' | 'net' | null
  lines: { amountCents: number | null }[]
  totals: { grossCents: number; vatCents: number; netCents: number }
  taxRegime: { code: string; chargesVat: boolean }
  issueBlockedBy: string[]
  refreshable: number
}

type Listed = { id: string; state: string; priceKind: 'gross' | 'net' | null }

type Customer = {
  bothPriceKinds: boolean
  assignments: { id: string; priceKind: string; netTariffForPrivateCustomer: boolean }[]
}

/**
 * An instance whose private Customer has the Authorization of both
 * Transactions twice: until 20 December under the default Tariff, which is
 * gross at 0.4567 per kWh, and from 21 December under a net Tariff at 0.40.
 * The first Transaction is so priced gross, the second net.
 */
async function instance() {
  const t: TestApp = await startTestApp({ citrineos: decemberCitrineos() })
  t.provider.signInAs(erika)
  const browser = t.openBrowser()
  await browser.get('/auth/login')
  const api: Api = apiOf(t.app, browser)
  await api.mutate('sync.run')

  const customer = await api.mutate<{ id: string }>('customers.create', {
    kind: 'private',
    name: 'Erika Mustermann',
    street: 'Heidestraße 17',
    postalCode: '51147',
    city: 'Köln',
    country: 'DE',
  })
  const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
  const card = authorizations.find((each) => each.label === 'Testkarte Blau')
  const other = authorizations.find((each) => each.label !== 'Testkarte Blau')
  if (!card || !other) throw new Error('the fixture has two Authorizations')

  const tariffs = await api.query<{ id: string; isDefault: boolean }[]>('tariffs.list')
  const grossTariff = tariffs.find((tariff) => tariff.isDefault)
  if (!grossTariff) throw new Error('there is a default Tariff')
  await api.mutate('priceVersions.create', {
    tariffId: grossTariff.id,
    validFrom: '2026-01-01',
    energyPrice: '0.4567',
  })
  const netTariff = await api.mutate<{ id: string }>('tariffs.create', {
    name: 'Gewerbe',
    priceKind: 'net',
  })
  await api.mutate('priceVersions.create', {
    tariffId: netTariff.id,
    validFrom: '2026-01-01',
    energyPrice: '0.40',
  })
  const early = await api.mutate<{ id: string }>('assignments.create', {
    customerId: customer.id,
    authorizationId: card.id,
    validFrom: '2026-01-01',
    validTo: '2026-12-20',
  })
  const late = await api.mutate<{ id: string }>('assignments.create', {
    customerId: customer.id,
    authorizationId: card.id,
    validFrom: '2026-12-21',
    tariffId: netTariff.id,
  })
  await api.mutate('operator.save', operatorMasterData())

  const listed = () => api.query<Listed[]>('invoices.list')
  return {
    t,
    api,
    customerId: customer.id,
    otherAuthorizationId: other.id,
    grossTariffId: grossTariff.id,
    netTariffId: netTariff.id,
    /** The Assignment that covers the Transaction of 11 December. */
    earlyId: early.id,
    /** The Assignment that covers the Transaction of 31 December. */
    lateId: late.id,
    createDrafts: async (period = december) =>
      (
        await api.mutate<{ id: string; drafts: { id: string }[] }>('invoices.createDraft', {
          customerId: customer.id,
          period,
        })
      ).drafts.map((draft) => draft.id),
    invoice: (id: string) => api.query<Invoice>('invoices.get', { id }),
    customer: () => api.query<Customer>('customers.get', { id: customer.id }),
    listed,
    /** The Drafts there are, as their Price Kinds. */
    draftKinds: async () =>
      (await listed())
        .filter((invoice) => invoice.state === 'draft')
        .map((invoice) => invoice.priceKind)
        .sort(),
    async pdfText(path: string) {
      const response = await t.app.inject({ method: 'GET', url: path, cookies: browser.cookies() })
      expect(response.statusCode).toBe(200)
      return textOf(response.rawPayload)
    },
  }
}

type Instance = Awaited<ReturnType<typeof instance>>

describe('the Price Kind of a Tariff', () => {
  let i: Instance
  beforeAll(async () => {
    i = await instance()
  })
  afterAll(() => i.t.stop())

  it('is chosen when the Tariff is created, and gross unless said', async () => {
    const plain = await i.api.mutate<{ id: string }>('tariffs.create', { name: 'Ohne Angabe' })

    const tariffs = await i.api.query<{ name: string; priceKind: string }[]>('tariffs.list')
    expect(tariffs.map(({ name, priceKind }) => `${name}: ${priceKind}`).sort()).toEqual([
      'Gewerbe: net',
      'Ohne Angabe: gross',
      'Standardtarif: gross',
    ])
    await i.api.mutate('tariffs.delete', { id: plain.id })
  })

  it('cannot be changed afterwards: nothing but the name of a Tariff can', async () => {
    await i.api.mutate('tariffs.rename', { id: i.netTariffId, name: 'Gewerbe', priceKind: 'gross' })

    expect(await i.api.query('tariffs.get', { id: i.netTariffId })).toMatchObject({
      name: 'Gewerbe',
      priceKind: 'net',
    })
  })

  it('warns of a net Tariff on an Assignment of a private Customer', async () => {
    const { assignments } = await i.customer()

    expect(
      assignments.map(({ id, priceKind, netTariffForPrivateCustomer }) => ({
        id,
        priceKind,
        netTariffForPrivateCustomer,
      })),
    ).toEqual([
      { id: i.earlyId, priceKind: 'gross', netTariffForPrivateCustomer: false },
      { id: i.lateId, priceKind: 'net', netTariffForPrivateCustomer: true },
    ])
  })
})

describe('a Customer whose Transactions resolve to gross and to net Tariffs', () => {
  let i: Instance
  let grossId: string
  let netId: string
  beforeAll(async () => {
    i = await instance()
  })
  afterAll(() => i.t.stop())

  it('gets one Draft per Price Kind, gross first, each tagged where Drafts are listed', async () => {
    const drafts = await i.createDrafts()
    expect(drafts).toHaveLength(2)
    ;[grossId, netId] = drafts as [string, string]

    expect((await i.listed()).map(({ id, priceKind }) => ({ id, priceKind }))).toEqual(
      expect.arrayContaining([
        { id: grossId, priceKind: 'gross' },
        { id: netId, priceKind: 'net' },
      ]),
    )
  })

  it('has the VAT extracted from the sum on the Draft with gross prices', async () => {
    expect(await i.invoice(grossId)).toMatchObject({
      priceKind: 'gross',
      period: december,
      lines: [{ amountCents: 331 }],
      // 3.31 includes 0.53 VAT at 19 %.
      totals: { grossCents: 331, vatCents: 53, netCents: 278 },
      issueBlockedBy: [],
      refreshable: 0,
    })
  })

  it('has the VAT added to the sum on the Draft with net prices', async () => {
    expect(await i.invoice(netId)).toMatchObject({
      priceKind: 'net',
      period: december,
      // 20 kWh at 0.40.
      lines: [{ amountCents: 800 }],
      // 19 % of 8.00 is 1.52.
      totals: { netCents: 800, vatCents: 152, grossCents: 952 },
      issueBlockedBy: [],
      refreshable: 0,
    })
  })

  it('reads the Price Kind in the column headers and the order of the totals of each preview', async () => {
    const gross = await i.pdfText(`/files/invoices/${grossId}/preview.pdf`)
    const net = await i.pdfText(`/files/invoices/${netId}/preview.pdf`)

    expect(gross).toContain('Preis je kWh (inkl. USt.) Betrag (inkl. USt.)')
    expect(gross).toContain(
      'Gesamtbetrag (brutto) 3,31 € darin enthaltene Umsatzsteuer (19 %) 0,53 € Nettobetrag 2,78 €',
    )
    expect(net).toContain('Preis je kWh (exkl. USt.) Betrag (exkl. USt.)')
    expect(net).toContain(
      'Summe (netto) 8,00 € zuzüglich Umsatzsteuer (19 %) 1,52 € Gesamtbetrag (brutto) 9,52 €',
    )
  })

  it('does not pull a Transaction of the other Price Kind in by a refresh', async () => {
    expect(await i.api.mutate('invoices.refresh', { id: grossId })).toEqual({ added: 0 })
    expect((await i.invoice(grossId)).lines).toHaveLength(1)
  })

  describe('when the Tariff of an Assignment changes', () => {
    it('moves the lines to the Draft of the other Price Kind and deletes the emptied Draft', async () => {
      // The Assignment of the second Transaction falls back to the default Tariff, which is gross.
      await i.api.mutate('assignments.setTariff', { id: i.lateId, tariffId: null })

      expect(await i.draftKinds()).toEqual(['gross'])
      await expect(i.invoice(netId)).rejects.toThrow('notFound')
      expect(await i.invoice(grossId)).toMatchObject({
        // The moved line is priced by the Tariff it resolves to now: 20 kWh at 0.4567.
        lines: [{ amountCents: 331 }, { amountCents: 913 }],
        totals: { grossCents: 1244 },
      })
    })

    it('takes a line off its Draft where the Customer has no Draft of the other Price Kind', async () => {
      await i.api.mutate('assignments.setTariff', { id: i.lateId, tariffId: i.netTariffId })

      expect(await i.draftKinds()).toEqual(['gross'])
      expect(await i.invoice(grossId)).toMatchObject({
        lines: [{ amountCents: 331 }],
        // Not a Transaction of this Draft: it belongs on one with net prices.
        refreshable: 0,
      })
    })

    it('creates the missing Draft when Drafts are next built', async () => {
      const created = await i.createDrafts()
      expect(created).toHaveLength(1)
      ;[netId] = created as [string]

      expect(await i.draftKinds()).toEqual(['gross', 'net'])
      expect(await i.invoice(netId)).toMatchObject({
        priceKind: 'net',
        lines: [{ amountCents: 800 }],
      })
    })
  })

  describe('when the default Tariff changes', () => {
    it('moves the lines of the Assignments that name no Tariff', async () => {
      await i.api.mutate('tariffs.setDefault', { id: i.netTariffId })

      // Both Transactions are priced net now, at 0.40: the Draft with gross prices is gone.
      expect(await i.draftKinds()).toEqual(['net'])
      expect(await i.invoice(netId)).toMatchObject({
        lines: [{ amountCents: 290 }, { amountCents: 800 }],
        totals: { netCents: 1090, vatCents: 207, grossCents: 1297 },
      })
    })

    it('and back: a line without a Draft of its Price Kind waits for the next build', async () => {
      await i.api.mutate('tariffs.setDefault', { id: i.grossTariffId })

      expect(await i.draftKinds()).toEqual(['net'])
      expect((await i.invoice(netId)).lines).toEqual([
        expect.objectContaining({ amountCents: 800 }),
      ])
      ;[grossId] = (await i.createDrafts()) as [string]
      expect(await i.draftKinds()).toEqual(['gross', 'net'])
    })
  })

  describe('once the Invoice with net prices is issued', () => {
    beforeAll(async () => {
      await i.api.mutate('invoices.issue', { id: netId })
    })

    it('freezes its Price Kind and its totals', async () => {
      expect(await i.invoice(netId)).toMatchObject({
        state: 'issued',
        priceKind: 'net',
        totals: { netCents: 800, vatCents: 152, grossCents: 952 },
      })
      const pdf = await i.pdfText(`/files/invoices/${netId}/invoice.pdf`)
      expect(pdf).toContain('Betrag (exkl. USt.)')
      expect(pdf).toContain('Gesamtbetrag (brutto) 9,52 €')
    })

    it('is never touched by a Tariff change, which moves no line of it', async () => {
      await i.api.mutate('assignments.setTariff', { id: i.lateId, tariffId: null })

      expect(await i.invoice(netId)).toMatchObject({
        state: 'issued',
        priceKind: 'net',
        lines: [{ amountCents: 800 }],
        totals: { grossCents: 952 },
      })
      expect((await i.invoice(grossId)).lines).toEqual([
        expect.objectContaining({ amountCents: 331 }),
      ])
      await i.api.mutate('assignments.setTariff', { id: i.lateId, tariffId: i.netTariffId })
    })

    it('is cancelled by a Cancellation Invoice of the same Price Kind', async () => {
      const cancellation = await i.api.mutate<{ id: string }>('invoices.cancel', {
        id: netId,
        reason: 'Falscher Tarif',
      })

      expect(await i.invoice(cancellation.id)).toMatchObject({
        priceKind: 'net',
        totals: { netCents: -800, vatCents: -152, grossCents: -952 },
      })
      const pdf = await i.pdfText(`/files/invoices/${cancellation.id}/invoice.pdf`)
      expect(pdf).toContain('Betrag (exkl. USt.)')
      expect(pdf).toContain('Summe (netto) -8,00 €')
    })
  })
})

describe('the warning that a Customer gets two Invoices per period', () => {
  let i: Instance
  beforeAll(async () => {
    i = await instance()
  })
  afterAll(() => i.t.stop())

  it('is not given while only one current Assignment is left', async () => {
    // The clock stands at 1 March 2027: the Assignment under the default Tariff has ended.
    expect((await i.customer()).bothPriceKinds).toBe(false)
  })

  it('is given when saving an Assignment makes the current Assignments resolve to both Price Kinds', async () => {
    await i.api.mutate('assignments.create', {
      customerId: i.customerId,
      authorizationId: i.otherAuthorizationId,
      validFrom: '2027-01-01',
    })

    expect((await i.customer()).bothPriceKinds).toBe(true)
  })

  it('goes away when the default Tariff is of the same Price Kind', async () => {
    expect(await i.api.mutate('tariffs.setDefault', { id: i.netTariffId })).toEqual({
      customersWithBothPriceKinds: [],
    })
    expect((await i.customer()).bothPriceKinds).toBe(false)
  })

  it('names the Customer when changing the default Tariff makes its Assignments resolve to both', async () => {
    expect(await i.api.mutate('tariffs.setDefault', { id: i.grossTariffId })).toEqual({
      customersWithBothPriceKinds: [
        { id: i.customerId, name: 'Erika Mustermann', customerNumber: expect.any(Number) },
      ],
    })
    expect((await i.customer()).bothPriceKinds).toBe(true)
  })

  it('is not given under a Tax Regime without VAT, where there is no split', async () => {
    await i.api.mutate('taxRegime.set', { validFrom: '2026-01-01', taxRegime: 'kleinunternehmer' })

    expect((await i.customer()).bothPriceKinds).toBe(false)
  })
})

describe('under a Tax Regime without VAT', () => {
  let i: Instance
  beforeAll(async () => {
    i = await instance()
    await i.api.mutate('taxRegime.set', { validFrom: '2026-01-01', taxRegime: 'kleinunternehmer' })
  })
  afterAll(() => i.t.stop())

  it('the Price Kind has no effect: one Draft holds the lines of gross and of net Tariffs', async () => {
    const drafts = await i.createDrafts()
    expect(drafts).toHaveLength(1)

    expect(await i.invoice(drafts[0] as string)).toMatchObject({
      priceKind: null,
      taxRegime: { code: 'kleinunternehmer', chargesVat: false },
      // The entered price is the price: 3.31 and 8.00.
      lines: [{ amountCents: 331 }, { amountCents: 800 }],
      totals: { grossCents: 1131, vatCents: 0, netCents: 1131 },
      issueBlockedBy: [],
    })
    expect(await i.draftKinds()).toEqual([null])
  })

  it('no line moves when a Tariff of the other Price Kind applies', async () => {
    const [draft] = await i.listed()
    await i.api.mutate('assignments.setTariff', { id: i.lateId, tariffId: null })

    expect((await i.invoice(draft?.id ?? '')).lines).toHaveLength(2)
  })
})

describe('a Customer with both Price Kinds over a Tax Regime switch', () => {
  let i: Instance
  beforeAll(async () => {
    i = await instance()
    // Regular VAT until 30 December, no VAT from 31 December on.
    await i.api.mutate('taxRegime.set', { validFrom: '2026-12-31', taxRegime: 'kleinunternehmer' })
  })
  afterAll(() => i.t.stop())

  it('gets a Draft per regime, each with the requested period cut at the switch day', async () => {
    const drafts = await i.createDrafts()
    expect(drafts).toHaveLength(2)

    const [before, after] = await Promise.all(drafts.map((id) => i.invoice(id)))
    expect(before).toMatchObject({
      period: { from: '2026-12-01', to: '2026-12-30' },
      taxRegime: { code: 'regularVat' },
      priceKind: 'gross',
      lines: [{ amountCents: 331 }],
    })
    expect(after).toMatchObject({
      period: { from: '2026-12-31', to: '2026-12-31' },
      taxRegime: { code: 'kleinunternehmer' },
      priceKind: null,
      lines: [{ amountCents: 800 }],
      totals: { grossCents: 800, vatCents: 0 },
    })
  })
})

describe('"Create Drafts for a period" for a Customer with both Price Kinds', () => {
  let i: Instance
  const run = () =>
    i.api.mutate<{ created: number }>('invoicingRun.createDrafts', { period: december })
  beforeAll(async () => {
    i = await instance()
  })
  afterAll(() => i.t.stop())

  it('has no pre-check item for the two Drafts', async () => {
    const preCheck = await i.api.query<{ items: { kind: string }[]; drafts: number }>(
      'invoicingRun.preCheck',
      { period: december },
    )

    expect(preCheck.drafts).toBe(2)
    expect(preCheck.items.map((item) => item.kind)).not.toContain('taxRegimeSwitch')
  })

  it('creates one Draft per Price Kind, and none when it is started again', async () => {
    expect(await run()).toEqual({ created: 2 })
    expect(await i.draftKinds()).toEqual(['gross', 'net'])

    expect(await run()).toEqual({ created: 0 })
  })

  it('creates the Draft that is missing after a Tariff change, beside the one there is', async () => {
    // To the default Tariff and back: the Draft with net prices goes, and the
    // line finds none when its Tariff is net again.
    await i.api.mutate('assignments.setTariff', { id: i.lateId, tariffId: null })
    await i.api.mutate('assignments.setTariff', { id: i.lateId, tariffId: i.netTariffId })
    expect(await i.draftKinds()).toEqual(['gross'])

    expect(await run()).toEqual({ created: 1 })
    expect(await i.draftKinds()).toEqual(['gross', 'net'])
  })
})
