import { describe, expect, it } from 'vitest'
import {
  type Belonging,
  belongingDifference,
  belongingOn,
  type CopiedFields,
  copiedFieldDifferences,
  householdPriceDifference,
  type Recorded,
  settle,
} from './rules.ts'

const copy: CopiedFields = {
  citrineosTransactionId: '1',
  citrineosStationId: 4,
  authorization: 'DEADBEEF',
  rawToken: null,
  startedAt: '2026-12-11T03:13:16.000Z',
  endedAt: '2026-12-11T04:43:16.000Z',
  meterStartWh: 1_500_000,
  meterStopWh: 1_507_250,
  citrineosTotalKwh: 7.25,
  stopReason: 'Local',
  stationName: 'cp001',
  meterSerialNumber: null,
  locationName: 'Hof',
  locationStreet: 'Heidestraße 17',
  locationPostalCode: '51147',
  locationCity: 'Köln',
  locationCountry: 'DE',
}

describe('cause 1: a sync changes a copied field of a Transaction on an issued document', () => {
  it('finds nothing while CitrineOS holds what the copy holds', () => {
    expect(copiedFieldDifferences(copy, { ...copy })).toEqual([])
  })

  it('names the field with the value of the copy and the value CitrineOS holds now', () => {
    expect(copiedFieldDifferences(copy, { ...copy, meterStopWh: 1_508_000 })).toEqual([
      { field: 'meterStopWh', oldValue: 1_507_250, newValue: 1_508_000 },
    ])
  })

  it('finds a difference in every copied field, each on its own', () => {
    const current: CopiedFields = {
      citrineosTransactionId: '2',
      citrineosStationId: null,
      authorization: 'CAFE',
      rawToken: 'CAFE',
      startedAt: '2026-12-11T03:14:00.000Z',
      endedAt: null,
      meterStartWh: 1,
      meterStopWh: 2,
      citrineosTotalKwh: 0.001,
      stopReason: null,
      stationName: 'cp002',
      meterSerialNumber: 'M-1',
      locationName: null,
      locationStreet: null,
      locationPostalCode: null,
      locationCity: null,
      locationCountry: null,
    }

    const differences = copiedFieldDifferences(copy, current)

    expect(differences.map((each) => each.field).sort()).toEqual(Object.keys(copy).sort())
    expect(differences).toContainEqual({
      field: 'endedAt',
      oldValue: '2026-12-11T04:43:16.000Z',
      newValue: null,
    })
  })

  it('does not count a token CitrineOS no longer keeps: a token once copied stays', () => {
    expect(
      copiedFieldDifferences({ ...copy, rawToken: 'CAFE' }, { ...copy, rawToken: null }),
    ).toEqual([])
  })
})

const erika = 'customer-erika'
const max = 'customer-max'
const assignments = [
  {
    id: 'a-1',
    authorizationId: 'auth-1',
    customerId: erika,
    billingMode: 'invoiced' as const,
    validFrom: '2026-01-01',
    validTo: '2026-11-30',
  },
  {
    id: 'a-2',
    authorizationId: 'auth-1',
    customerId: erika,
    billingMode: 'receiptOnly' as const,
    validFrom: '2026-12-01',
    validTo: null,
  },
]
const exemptions = [{ authorizationId: 'auth-2', validFrom: '2026-01-01', validTo: null }]

describe('where a Transaction belongs as of now', () => {
  it('is the Assignment that covers its start day', () => {
    expect(belongingOn(assignments, exemptions, 'auth-1', '2026-12-11')).toEqual({
      kind: 'assigned',
      assignmentId: 'a-2',
      customerId: erika,
      billingMode: 'receiptOnly',
    })
  })

  it('is exempt where an Exemption covers its start day', () => {
    expect(belongingOn(assignments, exemptions, 'auth-2', '2026-12-11')).toEqual({
      kind: 'exempt',
    })
  })

  it('is unassigned where neither does, or without an Authorization', () => {
    expect(belongingOn(assignments, exemptions, 'auth-1', '2025-12-31')).toEqual({
      kind: 'unassigned',
    })
    expect(belongingOn(assignments, exemptions, null, '2026-12-11')).toEqual({
      kind: 'unassigned',
    })
  })
})

describe('cause 2: an Assignment or Exemption change takes a Transaction away from its document', () => {
  const invoice = { kind: 'invoice' as const, customerId: erika }
  const receipt = { kind: 'chargingReceipt' as const, customerId: erika, assignmentId: 'a-2' }
  const invoiced = (customerId: string, assignmentId = 'a-1'): Belonging => ({
    kind: 'assigned',
    assignmentId,
    customerId,
    billingMode: 'invoiced',
  })
  const receiptOnly = (assignmentId: string): Belonging => ({
    kind: 'assigned',
    assignmentId,
    customerId: erika,
    billingMode: 'receiptOnly',
  })

  it('finds nothing while an invoiced Assignment of the Customer covers the Transaction', () => {
    expect(belongingDifference(invoice, invoiced(erika))).toBeUndefined()
  })

  it('finds nothing when another invoiced Assignment of the same Customer covers it', () => {
    expect(belongingDifference(invoice, invoiced(erika, 'a-9'))).toBeUndefined()
  })

  it('finds an Invoice whose Transaction now belongs to another Customer', () => {
    expect(belongingDifference(invoice, invoiced(max))).toEqual({
      field: 'belonging',
      oldValue: { kind: 'assigned', customerId: erika, billingMode: 'invoiced' },
      newValue: { kind: 'assigned', customerId: max, billingMode: 'invoiced' },
    })
  })

  it('finds an Invoice whose Transaction is now under the other Billing Mode', () => {
    expect(belongingDifference(invoice, receiptOnly('a-2'))?.newValue).toEqual({
      kind: 'assigned',
      customerId: erika,
      billingMode: 'receiptOnly',
    })
  })

  it('finds an Invoice whose Transaction is now exempt, or unassigned', () => {
    expect(belongingDifference(invoice, { kind: 'exempt' })?.newValue).toEqual({ kind: 'exempt' })
    expect(belongingDifference(invoice, { kind: 'unassigned' })?.newValue).toEqual({
      kind: 'unassigned',
    })
  })

  it('finds nothing while the Assignment of a Charging Receipt covers the Transaction', () => {
    expect(belongingDifference(receipt, receiptOnly('a-2'))).toBeUndefined()
  })

  it('finds a Charging Receipt whose Transaction another Assignment covers now, of the same Customer too', () => {
    expect(belongingDifference(receipt, receiptOnly('a-3'))).toEqual({
      field: 'belonging',
      oldValue: {
        kind: 'assigned',
        assignmentId: 'a-2',
        customerId: erika,
        billingMode: 'receiptOnly',
      },
      newValue: {
        kind: 'assigned',
        assignmentId: 'a-3',
        customerId: erika,
        billingMode: 'receiptOnly',
      },
    })
  })

  it('finds a Charging Receipt whose Transaction is now exempt', () => {
    expect(belongingDifference(receipt, { kind: 'exempt' })?.newValue).toEqual({ kind: 'exempt' })
  })
})

describe('cause 3: a household price change covers the start day of a Charging Receipt line', () => {
  const frozen = {
    method: 'householdSupplierPrice',
    householdPrices: [
      { validFrom: '2026-01-01', priceE4: 3000 },
      { validFrom: '2026-12-15', priceE4: 3500 },
    ],
  }

  it('finds nothing while the price of the start day is the one the document froze', () => {
    expect(
      householdPriceDifference(frozen, [{ validFrom: '2026-01-01', priceE4: 3000 }], '2026-12-11'),
    ).toBeUndefined()
  })

  it('finds a changed price that covers the start day', () => {
    expect(
      householdPriceDifference(frozen, [{ validFrom: '2026-01-01', priceE4: 3200 }], '2026-12-11'),
    ).toEqual({ field: 'householdPrice', oldValue: 3000, newValue: 3200 })
  })

  it('finds a new price that begins on or before the start day', () => {
    expect(
      householdPriceDifference(
        frozen,
        [...frozen.householdPrices, { validFrom: '2026-12-11', priceE4: 3300 }],
        '2026-12-11',
      ),
    ).toEqual({ field: 'householdPrice', oldValue: 3000, newValue: 3300 })
  })

  it('finds a removed price: no price covers the start day any more', () => {
    expect(householdPriceDifference(frozen, [], '2026-12-11')).toEqual({
      field: 'householdPrice',
      oldValue: 3000,
      newValue: null,
    })
  })

  it('finds nothing in a price change that does not cover the start day', () => {
    expect(
      householdPriceDifference(
        frozen,
        [
          { validFrom: '2026-01-01', priceE4: 3000 },
          { validFrom: '2026-12-12', priceE4: 9999 },
        ],
        '2026-12-11',
      ),
    ).toBeUndefined()
  })

  it('finds nothing on a Charging Receipt of another method, whatever the household price does', () => {
    expect(
      householdPriceDifference(
        { method: 'quantityOnly', householdPrices: [] },
        [{ validFrom: '2026-01-01', priceE4: 3200 }],
        '2026-12-11',
      ),
    ).toBeUndefined()
  })
})

describe('what a look at the current data does to the recorded Discrepancies', () => {
  const key = { line: 'line-1', cause: 'sync' as const, field: 'meterStopWh' }
  const found = { ...key, oldValue: 100, newValue: 200 }
  const open: Recorded = { ...key, id: 'd-1', newValue: 200, acknowledged: false }
  const acknowledged: Recorded = { ...open, acknowledged: true }
  const nothing = { raise: [], revise: [], end: [] }

  it('raises a Discrepancy for a difference nothing records yet', () => {
    expect(settle([], [found])).toEqual({ ...nothing, raise: [found] })
  })

  it('leaves a Discrepancy alone while the difference stays the same', () => {
    expect(settle([open], [found])).toEqual(nothing)
  })

  it('keeps one open Discrepancy up to date while the value moves on', () => {
    expect(settle([open], [{ ...found, newValue: 300 }])).toEqual({
      ...nothing,
      revise: [{ id: 'd-1', newValue: 300 }],
    })
  })

  it('ends a Discrepancy when the data returns to what the document says', () => {
    expect(settle([open], [])).toEqual({ ...nothing, end: ['d-1'] })
    expect(settle([acknowledged], [])).toEqual({ ...nothing, end: ['d-1'] })
  })

  it('raises nothing for a difference a User has acknowledged', () => {
    expect(settle([acknowledged], [found])).toEqual(nothing)
  })

  it('raises a new one for a later, different change, and keeps the acknowledged one', () => {
    const later = { ...found, newValue: 300 }

    expect(settle([acknowledged], [later])).toEqual({ ...nothing, raise: [later] })
  })

  it('ends the open one when the value returns to the one a User acknowledged', () => {
    const second: Recorded = { ...open, id: 'd-2', newValue: 300 }

    expect(settle([acknowledged, second], [found])).toEqual({ ...nothing, end: ['d-2'] })
  })

  it('compares values whatever the order of their parts', () => {
    const belonging = { line: 'line-1', cause: 'assignment' as const, field: 'belonging' }
    const recorded: Recorded = {
      ...belonging,
      id: 'd-3',
      newValue: { billingMode: 'invoiced', customerId: max, kind: 'assigned' },
      acknowledged: true,
    }

    expect(
      settle(
        [recorded],
        [
          {
            ...belonging,
            oldValue: { kind: 'unassigned' },
            newValue: { kind: 'assigned', customerId: max, billingMode: 'invoiced' },
          },
        ],
      ),
    ).toEqual(nothing)
  })

  it('treats each line, cause and field on its own', () => {
    const other = { ...found, line: 'line-2' }

    expect(settle([open], [found, other])).toEqual({ ...nothing, raise: [other] })
  })
})
