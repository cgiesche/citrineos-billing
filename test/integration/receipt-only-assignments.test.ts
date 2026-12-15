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
 * The recorded CitrineOS with its OCPP 1.6 Transaction moved to 11 December
 * 2026 (7.250 kWh), and two more of the same Authorization: one on 20
 * December 2026 (20 kWh) and one on 15 January 2027 (10 kWh).
 */
function winterCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Row
  recorded.startTime = '2026-12-11T03:13:16.000Z'
  recorded.endTime = '2026-12-11T04:43:16.000Z'
  tables.Transactions.push(
    {
      ...recorded,
      id: 70,
      transactionId: '70',
      startTime: '2026-12-20T10:00:00.000Z',
      endTime: '2026-12-20T12:00:00.000Z',
      totalKwh: 20,
      StartTransaction: { meterStart: 1_507_250 },
      StopTransaction: { meterStop: 1_527_250, idTokenValue: null },
    },
    {
      ...recorded,
      id: 71,
      transactionId: '71',
      startTime: '2027-01-15T10:00:00.000Z',
      endTime: '2027-01-15T11:00:00.000Z',
      totalKwh: 10,
      StartTransaction: { meterStart: 1_527_250 },
      StopTransaction: { meterStop: 1_537_250, idTokenValue: null },
    },
  )
  return citrineosAdapter(fakeHasura('2.1.0', tables).transport)
}

type Assignment = {
  id: string
  validFrom: string
  billingMode: string
  tariff: { id: string } | null
  vehicleReference: string
  employerName: string
  employerAddress: string
  costBasis: {
    methods: { validFrom: string; method: string; fromStart: boolean; begun: boolean }[]
    householdPrices: { validFrom: string; price: string }[]
    current: { method: string; price: string | null; valued: boolean }
  } | null
}
type Customer = { id: string; defaultBillingMode: string; assignments: Assignment[] }
type Transaction = { citrineosTransactionId: string; condition: string }

describe('receipt-only Assignments and their Cost Basis', () => {
  let t: TestApp
  let api: Api
  let customerId: string
  let cardId: string
  let defaultTariffId: string

  const customer = () => api.query<Customer>('customers.get', { id: customerId })
  const assignment = async () => (await customer()).assignments[0] as Assignment
  /** The conditions of the three Transactions, by start: 11 December, 20 December, 15 January. */
  const conditions = async () => {
    const all = await api.query<Transaction[]>('transactions.list')
    return ['1', '70', '71'].map(
      (id) => all.find((each) => each.citrineosTransactionId === id)?.condition,
    )
  }
  /** Creates an Assignment of the card, and deletes the one before it. */
  const assign = async (input: Row) => {
    for (const { id } of (await customer()).assignments)
      await api.mutate('assignments.delete', { id })
    return api.mutate<{ id: string }>('assignments.create', {
      customerId,
      authorizationId: cardId,
      validFrom: '2026-12-01',
      ...input,
    })
  }

  beforeAll(async () => {
    // 20 January 2027: the year 2027 has begun.
    t = await startTestApp({
      citrineos: winterCitrineos(),
      startAt: new Date('2027-01-20T08:00:00Z'),
    })
    t.provider.signInAs(erika)
    const browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)
    await api.mutate('sync.run')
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
    cardId = authorizations.find((each) => each.label === 'Testkarte Blau')?.id as string
    const tariffs = await api.query<{ id: string; isDefault: boolean }[]>('tariffs.list')
    defaultTariffId = tariffs.find((tariff) => tariff.isDefault)?.id as string
    // A Tariff that would price everything, were it asked.
    await api.mutate('priceVersions.create', {
      tariffId: defaultTariffId,
      validFrom: '2026-01-01',
      energyPrice: '0.4567',
    })
    await api.mutate('operator.save', operatorMasterData())
  })

  afterAll(() => t.stop())

  it('offers the two methods of the core and the Strompreispauschale of the Germany module', async () => {
    expect(await api.query('assignments.costBasisMethods')).toEqual([
      { code: 'householdSupplierPrice', name: null },
      { code: 'quantityOnly', name: null },
      {
        code: 'strompreispauschale',
        name: {
          de: 'Strompreispauschale',
          en: 'Strompreispauschale (statutory flat electricity price)',
        },
      },
    ])
  })

  it('takes the Billing Mode of a new Assignment from the Customer, and then needs a Cost Basis', async () => {
    expect((await customer()).defaultBillingMode).toBe('receiptOnly')
    await expect(
      api.mutate('assignments.create', { customerId, authorizationId: cardId }),
    ).rejects.toThrow('costBasisMissing')

    await assign({
      costBasis: { method: 'quantityOnly' },
      vehicleReference: 'K-EM 1234 (Dienstwagen)',
      employerName: 'Beispiel GmbH',
      employerAddress: 'Musterweg 1\n50667 Köln',
    })

    expect(await assignment()).toMatchObject({
      billingMode: 'receiptOnly',
      tariff: null,
      vehicleReference: 'K-EM 1234 (Dienstwagen)',
      employerName: 'Beispiel GmbH',
      employerAddress: 'Musterweg 1\n50667 Köln',
      costBasis: {
        methods: [{ validFrom: '2026-12-01', method: 'quantityOnly', fromStart: true }],
        householdPrices: [],
        current: { method: 'quantityOnly', price: null, valued: true },
      },
    })
  })

  it('needs neither vehicle reference nor employer, and changes them later', async () => {
    await assign({ costBasis: { method: 'quantityOnly' } })
    expect(await assignment()).toMatchObject({ vehicleReference: '', employerName: '' })

    await api.mutate('assignments.setReceiptDetails', {
      id: (await assignment()).id,
      vehicleReference: 'K-EM 1234',
      employerName: '',
      employerAddress: '',
    })

    expect(await assignment()).toMatchObject({ vehicleReference: 'K-EM 1234', employerName: '' })
  })

  it('refuses the address of an employer without its name', async () => {
    const employerAddress = 'Musterweg 1\n50667 Köln'
    await expect(
      assign({ costBasis: { method: 'quantityOnly' }, employerAddress }),
    ).rejects.toThrow('employerNameMissing')
    await assign({ costBasis: { method: 'quantityOnly' } })

    await expect(
      api.mutate('assignments.setReceiptDetails', {
        id: (await assignment()).id,
        vehicleReference: '',
        employerName: '',
        employerAddress,
      }),
    ).rejects.toThrow('employerNameMissing')
  })

  it('refuses a Tariff on a receipt-only Assignment and a Cost Basis on an invoiced one', async () => {
    await expect(
      assign({ costBasis: { method: 'quantityOnly' }, tariffId: defaultTariffId }),
    ).rejects.toThrow('receiptOnlyHasNoTariff')
    await expect(
      assign({ billingMode: 'invoiced', costBasis: { method: 'quantityOnly' } }),
    ).rejects.toThrow('assignmentNotReceiptOnly')
    await expect(
      assign({ billingMode: 'invoiced', vehicleReference: 'K-EM 1234' }),
    ).rejects.toThrow('assignmentNotReceiptOnly')
    await expect(assign({ costBasis: { method: 'officialPrice' } })).rejects.toThrow(
      'costBasisMethodUnknown',
    )

    const { id } = await assign({ costBasis: { method: 'quantityOnly' } })
    await expect(
      api.mutate('assignments.setTariff', { id, tariffId: defaultTariffId }),
    ).rejects.toThrow('receiptOnlyHasNoTariff')

    const invoiced = await assign({ billingMode: 'invoiced' })
    for (const [procedure, input] of [
      ['assignments.setCostBasisMethod', { validFrom: null, method: 'quantityOnly' }],
      ['assignments.setHouseholdPrice', { validFrom: '2026-12-01', price: '0.30' }],
      [
        'assignments.setReceiptDetails',
        { vehicleReference: 'K-EM 1234', employerName: '', employerAddress: '' },
      ],
    ] as const) {
      await expect(api.mutate(procedure, { id: invoiced.id, ...input })).rejects.toThrow(
        'assignmentNotReceiptOnly',
      )
    }
  })

  it('with quantity only, makes every Transaction an Unreceipted Transaction', async () => {
    await assign({ billingMode: 'invoiced' })
    expect(await conditions()).toEqual(['uninvoiced', 'uninvoiced', 'uninvoiced'])

    await assign({ costBasis: { method: 'quantityOnly' } })

    expect(await conditions()).toEqual(['unreceipted', 'unreceipted', 'unreceipted'])
    expect(
      (await api.query<Transaction[]>('transactions.list', { condition: 'unreceipted' })).length,
    ).toBe(3)
  })

  it('never lets a Transaction of a receipt-only Assignment reach an Invoice Draft', async () => {
    await assign({ costBasis: { method: 'quantityOnly' } })

    await expect(
      api.mutate('invoices.createDraft', {
        customerId,
        period: { from: '2026-12-01', to: '2026-12-31' },
      }),
    ).rejects.toThrow('noTransactionsForDraft')
  })

  it('takes a Transaction off an Invoice Draft when a receipt-only Assignment comes to cover it', async () => {
    const invoiced = await assign({ billingMode: 'invoiced' })
    const draft = await api.mutate<{ id: string }>('invoices.createDraft', {
      customerId,
      period: { from: '2026-12-01', to: '2026-12-31' },
    })
    expect((await conditions()).slice(0, 2)).toEqual(['onDraft', 'onDraft'])

    // The invoiced Assignment ends on 15 December; a receipt-only one follows it.
    await api.mutate('assignments.update', {
      id: invoiced.id,
      validFrom: '2026-12-01',
      validTo: '2026-12-15',
    })
    await api.mutate('assignments.create', {
      customerId,
      authorizationId: cardId,
      validFrom: '2026-12-16',
      costBasis: { method: 'quantityOnly' },
    })

    expect(await conditions()).toEqual(['onDraft', 'unreceipted', 'unreceipted'])
    const { lines } = await api.query<{ lines: unknown[] }>('invoices.get', { id: draft.id })
    expect(lines).toHaveLength(1)
    await api.mutate('invoices.deleteDraft', { id: draft.id })
  })

  describe('with the household supplier price', () => {
    let id: string

    beforeAll(async () => {
      ;({ id } = await assign({ costBasis: { method: 'householdSupplierPrice' } }))
    })

    it('is not priceable while no price is entered', async () => {
      expect(await conditions()).toEqual(['notPriceable', 'notPriceable', 'notPriceable'])
      expect((await assignment()).costBasis?.current).toEqual({
        method: 'householdSupplierPrice',
        price: null,
        valued: false,
      })
    })

    it('values a Transaction by the dated price in force on its start day', async () => {
      await api.mutate('assignments.setHouseholdPrice', {
        id,
        validFrom: '2026-12-15',
        price: '0.3612',
      })

      // 11 December lies before the first price.
      expect(await conditions()).toEqual(['notPriceable', 'unreceipted', 'unreceipted'])

      await api.mutate('assignments.setHouseholdPrice', {
        id,
        validFrom: '2026-12-01',
        price: '0.35',
      })
      await api.mutate('assignments.setHouseholdPrice', {
        id,
        validFrom: '2027-01-01',
        price: '0.3890',
      })

      expect(await conditions()).toEqual(['unreceipted', 'unreceipted', 'unreceipted'])
      expect((await assignment()).costBasis).toMatchObject({
        householdPrices: [
          { validFrom: '2026-12-01', price: '0.3500' },
          { validFrom: '2026-12-15', price: '0.3612' },
          { validFrom: '2027-01-01', price: '0.3890' },
        ],
        // Today is 20 January 2027.
        current: { method: 'householdSupplierPrice', price: '0.3890', valued: true },
      })
    })

    it('changes a price at any time, and removes one', async () => {
      await api.mutate('assignments.setHouseholdPrice', {
        id,
        validFrom: '2026-12-15',
        price: '0.37',
      })
      await api.mutate('assignments.removeHouseholdPrice', { id, validFrom: '2026-12-01' })

      expect((await assignment()).costBasis?.householdPrices).toEqual([
        { validFrom: '2026-12-15', price: '0.3700' },
        { validFrom: '2027-01-01', price: '0.3890' },
      ])
      expect(await conditions()).toEqual(['notPriceable', 'unreceipted', 'unreceipted'])
    })

    it('refuses a price that is no price', async () => {
      for (const price of ['', '-0.30', '0,30', '0.12345', 'gratis']) {
        await expect(
          api.mutate('assignments.setHouseholdPrice', { id, validFrom: '2027-02-01', price }),
        ).rejects.toThrow()
      }
    })

    it('takes a first price along when the Assignment is created, valid from its start', async () => {
      await assign({ costBasis: { method: 'householdSupplierPrice', householdPrice: '0.31' } })

      expect((await assignment()).costBasis?.householdPrices).toEqual([
        { validFrom: '2026-12-01', price: '0.3100' },
      ])
      expect(await conditions()).toEqual(['unreceipted', 'unreceipted', 'unreceipted'])
    })
  })

  describe('with the Strompreispauschale', () => {
    let overrideId: string

    beforeAll(async () => {
      await assign({ costBasis: { method: 'strompreispauschale' } })
    })

    it('values the Transactions of 2026 at 0.34 EUR per kWh, and has no value for 2027', async () => {
      expect(await conditions()).toEqual(['unreceipted', 'unreceipted', 'notPriceable'])
      // Today is 20 January 2027.
      expect((await assignment()).costBasis?.current).toEqual({
        method: 'strompreispauschale',
        price: null,
        valued: false,
      })
    })

    it('values the Transactions of 2027 once an Override fills the year', async () => {
      ;({ id: overrideId } = await api.mutate<{ id: string }>('referenceValues.createOverride', {
        series: 'strompreispauschale',
        validFrom: '2027-01-01',
        value: 3200,
        reason: 'Wert für 2027 laut Steuerberatung, noch nicht ausgeliefert',
      }))

      expect(await conditions()).toEqual(['unreceipted', 'unreceipted', 'unreceipted'])
      expect((await assignment()).costBasis?.current).toEqual({
        method: 'strompreispauschale',
        price: '0.3200',
        valued: true,
      })
    })

    it('loses the value again when the Override is removed', async () => {
      await api.mutate('referenceValues.removeOverride', { id: overrideId })

      expect(await conditions()).toEqual(['unreceipted', 'unreceipted', 'notPriceable'])
    })

    it('is reported by the pre-check of the invoicing run as lacking a Cost Basis value, not a Price Version', async () => {
      const { items, drafts } = await api.query<{ items: { kind: string }[]; drafts: number }>(
        'invoicingRun.preCheck',
        { period: { from: '2026-12-01', to: '2027-01-31' } },
      )

      const kinds = items.map((item) => item.kind)
      expect(kinds).not.toContain('noPriceVersion')
      expect(items).toContainEqual(
        expect.objectContaining({ kind: 'noCostBasisValue', transactions: 1 }),
      )
      // The Charging Receipt Draft of 2026; 2027 has no valued Transaction.
      expect(drafts).toBe(1)
    })
  })

  describe('a change of the method', () => {
    let id: string

    beforeAll(async () => {
      ;({ id } = await assign({ costBasis: { method: 'strompreispauschale' } }))
    })

    it('starts on a 1 January after the start of the Assignment', async () => {
      await api.mutate('assignments.setCostBasisMethod', {
        id,
        validFrom: '2027-01-01',
        method: 'quantityOnly',
      })

      expect((await assignment()).costBasis).toMatchObject({
        methods: [
          { validFrom: '2026-12-01', method: 'strompreispauschale', fromStart: true, begun: true },
          { validFrom: '2027-01-01', method: 'quantityOnly', fromStart: false, begun: true },
        ],
        current: { method: 'quantityOnly', valued: true },
      })
      // 2026 by the Strompreispauschale, 2027 by quantity only.
      expect(await conditions()).toEqual(['unreceipted', 'unreceipted', 'unreceipted'])
    })

    it('starts on no other day', async () => {
      for (const validFrom of ['2027-01-02', '2026-12-31', '2026-01-01']) {
        await expect(
          api.mutate('assignments.setCostBasisMethod', { id, validFrom, method: 'quantityOnly' }),
        ).rejects.toThrow('costBasisMethodStart')
      }
    })

    it('can lie in a year that has not begun, which the answer says', async () => {
      await api.mutate('assignments.setCostBasisMethod', {
        id,
        validFrom: '2028-01-01',
        method: 'householdSupplierPrice',
      })

      expect((await assignment()).costBasis?.methods.at(-1)).toEqual({
        validFrom: '2028-01-01',
        method: 'householdSupplierPrice',
        fromStart: false,
        begun: false,
      })
    })

    it('replaces the method of a year, and that of the start of the Assignment', async () => {
      await api.mutate('assignments.setCostBasisMethod', {
        id,
        validFrom: '2027-01-01',
        method: 'strompreispauschale',
      })
      await api.mutate('assignments.setCostBasisMethod', {
        id,
        validFrom: null,
        method: 'quantityOnly',
      })

      expect((await assignment()).costBasis?.methods.map((each) => each.method)).toEqual([
        'quantityOnly',
        'strompreispauschale',
        'householdSupplierPrice',
      ])
      expect(await conditions()).toEqual(['unreceipted', 'unreceipted', 'notPriceable'])
    })

    it('is taken back by removing it', async () => {
      await api.mutate('assignments.removeCostBasisChange', { id, validFrom: '2027-01-01' })

      expect((await assignment()).costBasis?.methods.map((each) => each.validFrom)).toEqual([
        '2026-12-01',
        '2028-01-01',
      ])
      expect(await conditions()).toEqual(['unreceipted', 'unreceipted', 'unreceipted'])
    })

    it('refuses a method the Jurisdiction does not offer', async () => {
      await expect(
        api.mutate('assignments.setCostBasisMethod', { id, validFrom: null, method: 'tariff' }),
      ).rejects.toThrow('costBasisMethodUnknown')
    })
  })

  it('never changes the Billing Mode of an Assignment', async () => {
    const { id } = await assign({ costBasis: { method: 'quantityOnly' } })

    await expect(
      t.database.pool.query(
        `UPDATE assignments SET billing_mode = 'invoiced', cost_basis_method = NULL WHERE id = $1`,
        [id],
      ),
    ).rejects.toThrow('cannot be changed')
  })
})
