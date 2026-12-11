import { describe, expect, it } from 'vitest'
import {
  addVat,
  assignmentChangeRefusal,
  billedQuantityWh,
  conditionOf,
  conflictingEntry,
  dayOf,
  extractVat,
  formatKwh,
  holdReasonOf,
  isDay,
  labelOf,
  lineAmountCents,
  lineBlockOf,
  overlaps,
  parseUnitPrice,
  priceVersionFor,
  transactionsForDraft,
} from './rules.ts'

const berlin = 'Europe/Berlin'

describe('day boundaries in the configured time zone', () => {
  it('puts an instant just before local midnight on the earlier day', () => {
    expect(dayOf(new Date('2026-12-31T22:59:59Z'), berlin)).toBe('2026-12-31')
  })

  it('puts local midnight on the new day', () => {
    expect(dayOf(new Date('2026-12-31T23:00:00Z'), berlin)).toBe('2027-01-01')
  })

  it('follows daylight saving time', () => {
    // In summer Berlin is two hours ahead of UTC.
    expect(dayOf(new Date('2026-06-30T21:59:59Z'), berlin)).toBe('2026-06-30')
    expect(dayOf(new Date('2026-06-30T22:00:00Z'), berlin)).toBe('2026-07-01')
  })

  it('gives another day in another time zone for the same instant', () => {
    const instant = new Date('2026-12-31T23:30:00Z')
    expect(dayOf(instant, berlin)).toBe('2027-01-01')
    expect(dayOf(instant, 'America/New_York')).toBe('2026-12-31')
  })
})

describe('Label of an Authorization', () => {
  const card = { operatorLabel: null, citrineosName: null, tokenValue: '04A1B2C3D4E5F6' }

  it("is the Operator's own text where given", () => {
    expect(
      labelOf({ ...card, operatorLabel: 'Dienstwagen Erika', citrineosName: 'Testkarte Blau' }),
    ).toBe('Dienstwagen Erika')
    expect(labelOf({ ...card, operatorLabel: 'Dienstwagen Erika' })).toBe('Dienstwagen Erika')
  })

  it('is otherwise the CitrineOS name', () => {
    expect(labelOf({ ...card, citrineosName: 'Testkarte Blau' })).toBe('Testkarte Blau')
  })

  it('is otherwise the token value', () => {
    expect(labelOf(card)).toBe('04A1B2C3D4E5F6')
  })
})

describe('the periods of the Assignments and Exemptions of one Authorization', () => {
  const period = (validFrom: string, validTo: string | null = null) => ({ validFrom, validTo })

  it('overlap when they share a day, the first and the last day included', () => {
    expect(overlaps(period('2026-01-01', '2026-01-31'), period('2026-01-31', '2026-02-28'))).toBe(
      true,
    )
    expect(overlaps(period('2026-01-31', '2026-02-28'), period('2026-01-01', '2026-01-31'))).toBe(
      true,
    )
    expect(overlaps(period('2026-01-10', '2026-01-10'), period('2026-01-01', '2026-01-31'))).toBe(
      true,
    )
  })

  it('do not overlap when one ends the day before the other starts', () => {
    expect(overlaps(period('2026-01-01', '2026-01-31'), period('2026-02-01', '2026-02-28'))).toBe(
      false,
    )
    expect(overlaps(period('2026-02-01', '2026-02-28'), period('2026-01-01', '2026-01-31'))).toBe(
      false,
    )
  })

  it('overlap with an open-ended period from its first day on, however late the other starts', () => {
    expect(overlaps(period('2026-01-01'), period('2031-07-01', '2031-07-01'))).toBe(true)
    expect(overlaps(period('2031-07-01', '2031-07-01'), period('2026-01-01'))).toBe(true)
    expect(overlaps(period('2026-02-01'), period('2026-01-01', '2026-02-01'))).toBe(true)
  })

  it('do not overlap with an open-ended period that starts after the other ends', () => {
    expect(overlaps(period('2026-02-01'), period('2026-01-01', '2026-01-31'))).toBe(false)
    expect(overlaps(period('2026-01-01', '2026-01-31'), period('2026-02-01'))).toBe(false)
  })

  it('always overlap when both are open-ended', () => {
    expect(overlaps(period('2026-01-01'), period('2031-07-01'))).toBe(true)
    expect(overlaps(period('2031-07-01'), period('2026-01-01'))).toBe(true)
  })

  it('name the earliest entry a new period conflicts with, and none when it fits in a gap', () => {
    const entries = [
      { id: 'open', ...period('2026-07-01') },
      { id: 'spring', ...period('2026-03-01', '2026-05-31') },
      { id: 'winter', ...period('2026-01-01', '2026-01-31') },
    ]

    expect(conflictingEntry(period('2026-05-31'), entries)?.id).toBe('spring')
    expect(conflictingEntry(period('2026-06-30'), entries)?.id).toBe('open')
    expect(conflictingEntry(period('2026-02-01', '2026-02-28'), entries)).toBeUndefined()
    expect(conflictingEntry(period('2026-06-01', '2026-06-30'), entries)).toBeUndefined()
  })
})

describe('a calendar day', () => {
  it('is written YYYY-MM-DD and exists', () => {
    expect(isDay('2026-12-31')).toBe(true)
    expect(isDay('2028-02-29')).toBe(true)
    expect(isDay('2026-02-30')).toBe(false)
    expect(isDay('31.12.2026')).toBe(false)
    expect(isDay('2026-12-31T00:00:00Z')).toBe(false)
  })
})

describe('billed quantity', () => {
  const readings = (meterStartWh: number | null, meterStopWh: number | null, totalKwh = null) => ({
    meterStartWh,
    meterStopWh,
    citrineosTotalKwh: totalKwh as number | null,
  })

  it('is the end reading minus the start reading', () => {
    expect(billedQuantityWh(readings(1_500_000, 1_507_250))).toBe(7250)
  })

  it('is printed in kWh with 3 decimals', () => {
    expect(formatKwh(7250)).toBe('7.250')
    expect(formatKwh(5)).toBe('0.005')
    expect(formatKwh(12_000)).toBe('12.000')
  })

  it('is not determined when a reading is missing', () => {
    expect(billedQuantityWh(readings(null, 1_507_250))).toBeUndefined()
    expect(billedQuantityWh(readings(1_500_000, null))).toBeUndefined()
  })

  it('is not determined when the end reading lies below the start reading', () => {
    expect(billedQuantityWh(readings(1_507_250, 1_500_000))).toBeUndefined()
  })

  it('is not determined when the readings contradict the total CitrineOS reports', () => {
    expect(
      billedQuantityWh({ meterStartWh: 0, meterStopWh: 7250, citrineosTotalKwh: 7.27 }),
    ).toBeUndefined()
  })

  it('accepts a CitrineOS total within 0.01 kWh, floating-point noise included', () => {
    expect(billedQuantityWh({ meterStartWh: 0, meterStopWh: 7250, citrineosTotalKwh: 7.26 })).toBe(
      7250,
    )
    expect(
      billedQuantityWh({
        meterStartWh: 0,
        meterStopWh: 1600,
        citrineosTotalKwh: 1.6000000000000227,
      }),
    ).toBe(1600)
  })
})

describe('why a Transaction is held', () => {
  const reason = (
    meterStartWh: number | null,
    meterStopWh: number | null,
    citrineosTotalKwh: number | null = null,
  ) => holdReasonOf({ meterStartWh, meterStopWh, citrineosTotalKwh })

  it('is a missing reading, whichever it is', () => {
    expect(reason(null, 1_507_250, 7.25)).toBe('readingMissing')
    expect(reason(1_500_000, null, 7.25)).toBe('readingMissing')
    expect(reason(null, null)).toBe('readingMissing')
  })

  it('is an end reading below the start reading, by as little as 1 Wh', () => {
    expect(reason(1_500_001, 1_500_000, 0)).toBe('readingsBackwards')
  })

  it('is a reading difference more than 0.01 kWh away from the total CitrineOS reports', () => {
    expect(reason(0, 7250, 7.261)).toBe('totalContradicts')
    expect(reason(0, 7250, 7.239)).toBe('totalContradicts')
    expect(reason(0, 7250, 0)).toBe('totalContradicts')
  })

  it('is none at a difference of exactly 0.01 kWh, above or below', () => {
    expect(reason(0, 7250, 7.26)).toBeUndefined()
    expect(reason(0, 7250, 7.24)).toBeUndefined()
  })

  it('is none when the readings agree with the total, or CitrineOS reports no total', () => {
    expect(reason(1_500_000, 1_507_250, 7.25)).toBeUndefined()
    expect(reason(1_500_000, 1_507_250)).toBeUndefined()
    expect(reason(1000, 1000, 0)).toBeUndefined()
  })

  it('stays the same when a User has released the Transaction', () => {
    expect(
      holdReasonOf({ meterStartWh: 0, meterStopWh: 7250, citrineosTotalKwh: 9, released: true }),
    ).toBe('totalContradicts')
  })
})

describe('the billed quantity of a released Transaction', () => {
  const released = (meterStartWh: number | null, meterStopWh: number | null) =>
    billedQuantityWh({ meterStartWh, meterStopWh, citrineosTotalKwh: 9, released: true })

  it('is the reading difference, whatever total CitrineOS reports', () => {
    expect(released(0, 7250)).toBe(7250)
  })

  it('is still not determined when a reading is missing or the readings run backwards', () => {
    expect(released(null, 7250)).toBeUndefined()
    expect(released(7250, 0)).toBeUndefined()
  })
})

describe('line amount', () => {
  const price = (text: string) => parseUnitPrice(text) as number

  it('is quantity times unit price', () => {
    // 10.000 kWh at 0.45 EUR
    expect(lineAmountCents(10_000, price('0.45'))).toBe(450)
  })

  it('is rounded commercially to the cent', () => {
    // 7.250 kWh at 0.4567 EUR = 3.311075 EUR
    expect(lineAmountCents(7250, price('0.4567'))).toBe(331)
    // 7.250 kWh at 0.4573 EUR = 3.315425 EUR
    expect(lineAmountCents(7250, price('0.4573'))).toBe(332)
  })

  it('rounds exactly half a cent up', () => {
    // 0.500 kWh at 0.01 EUR = 0.005 EUR
    expect(lineAmountCents(500, price('0.01'))).toBe(1)
    // 1.500 kWh at 0.35 EUR = 0.525 EUR
    expect(lineAmountCents(1500, price('0.35'))).toBe(53)
  })

  it('gives a normal line of 0 for a price of 0', () => {
    expect(lineAmountCents(7250, price('0'))).toBe(0)
  })

  it('adds the flat fee of the Transaction', () => {
    // 7.250 kWh at 0.4567 EUR = 3.311075 EUR, plus 1.50 EUR
    expect(lineAmountCents(7250, price('0.4567'), 150)).toBe(481)
  })

  it('is the flat fee alone for a price of 0', () => {
    expect(lineAmountCents(7250, price('0'), 150)).toBe(150)
  })
})

describe('unit price', () => {
  it('holds up to 4 decimals', () => {
    expect(parseUnitPrice('0.4567')).toBe(4567)
    expect(parseUnitPrice('0.45')).toBe(4500)
    expect(parseUnitPrice('1')).toBe(10_000)
  })

  it('refuses a fifth decimal, a negative price and anything that is no number', () => {
    expect(parseUnitPrice('0.45678')).toBeUndefined()
    expect(parseUnitPrice('-0.45')).toBeUndefined()
    expect(parseUnitPrice('0,45')).toBeUndefined()
    expect(parseUnitPrice('')).toBeUndefined()
  })
})

describe('VAT extracted from a gross sum', () => {
  it('splits 119.00 at 19 % into 19.00 VAT and 100.00 net', () => {
    expect(extractVat(11_900, 1900)).toEqual({ vatCents: 1900, netCents: 10_000 })
  })

  it('rounds the VAT commercially and lets net be the remainder', () => {
    // 3.31 / 1.19 * 0.19 = 0.52849…
    expect(extractVat(331, 1900)).toEqual({ vatCents: 53, netCents: 278 })
    // 0.03 / 1.19 * 0.19 = 0.00479…
    expect(extractVat(3, 1900)).toEqual({ vatCents: 0, netCents: 3 })
  })

  it('is taken once from the sum, not per line', () => {
    // Two lines of 0.03 each would carry 0 VAT each; their sum carries 0.01.
    expect(extractVat(6, 1900)).toEqual({ vatCents: 1, netCents: 5 })
  })
})

describe('Price Version', () => {
  const versions = [
    { validFrom: '2026-01-01', energyPrice: '0.4000' },
    { validFrom: '2026-12-11', energyPrice: '0.4500' },
  ]

  it('is the one in force on the day', () => {
    expect(priceVersionFor('2026-12-10', versions)?.energyPrice).toBe('0.4000')
    expect(priceVersionFor('2026-12-11', versions)?.energyPrice).toBe('0.4500')
    expect(priceVersionFor('2027-06-01', versions)?.energyPrice).toBe('0.4500')
  })

  it('is none before the first valid-from day', () => {
    expect(priceVersionFor('2025-12-31', versions)).toBeUndefined()
  })
})

describe('Transactions of a Draft for a Customer and a Billing Period', () => {
  const december = { from: '2026-12-01', to: '2026-12-31' }
  const transaction = (id: string, startedAt: string, overrides = {}) => ({
    id,
    authorizationId: 'card',
    startedAt: new Date(startedAt),
    endedAt: new Date(new Date(startedAt).getTime() + 60 * 60_000) as Date | null,
    meterStartWh: 1000,
    meterStopWh: 6000,
    citrineosTotalKwh: 5,
    ...overrides,
  })
  const world = {
    period: december,
    timeZone: berlin,
    assignments: [{ authorizationId: 'card', validFrom: '2026-01-01', validTo: null }],
    exemptions: [] as { authorizationId: string; validFrom: string; validTo: string | null }[],
    priceVersionsOf: (): { validFrom: string }[] => [{ validFrom: '2026-01-01' }],
  }
  const chosen = (transactions: ReturnType<typeof transaction>[], changes = {}) =>
    transactionsForDraft({ ...world, ...changes, transactions }).map((t) => t.id)

  it('holds the Transactions whose start day lies in the period, first and last day included', () => {
    expect(
      chosen([
        transaction('november', '2026-11-30T22:59:59Z'),
        transaction('first-minute', '2026-11-30T23:00:00Z'),
        transaction('middle', '2026-12-11T03:13:00Z'),
        transaction('last-minute', '2026-12-31T22:59:59Z'),
        transaction('january', '2026-12-31T23:00:00Z'),
      ]),
    ).toEqual(['first-minute', 'middle', 'last-minute'])
  })

  it('goes by the start day, wherever the Transaction ends', () => {
    expect(chosen([transaction('over-midnight', '2026-12-31T22:30:00Z')])).toEqual([
      'over-midnight',
    ])
  })

  it('leaves out a Transaction no Assignment of the Customer covers on its start day', () => {
    const assignments = [
      { authorizationId: 'card', validFrom: '2026-12-10', validTo: '2026-12-20' },
    ]
    expect(
      chosen(
        [
          transaction('before', '2026-12-09T12:00:00Z'),
          transaction('first-day', '2026-12-10T12:00:00Z'),
          transaction('last-day', '2026-12-20T12:00:00Z'),
          transaction('after', '2026-12-21T12:00:00Z'),
          transaction('other-card', '2026-12-15T12:00:00Z', { authorizationId: 'other' }),
          transaction('no-card', '2026-12-15T12:00:00Z', { authorizationId: null }),
        ],
        { assignments },
      ),
    ).toEqual(['first-day', 'last-day'])
  })

  it('leaves out an exempt Transaction: one an Exemption of its Authorization covers on its start day', () => {
    const exemptions = [
      { authorizationId: 'card', validFrom: '2026-12-10', validTo: '2026-12-20' },
      { authorizationId: 'other', validFrom: '2026-12-01', validTo: null },
    ]
    expect(
      chosen(
        [
          transaction('before', '2026-12-09T12:00:00Z'),
          transaction('first-day', '2026-12-10T12:00:00Z'),
          transaction('last-day', '2026-12-20T12:00:00Z'),
          transaction('after', '2026-12-21T12:00:00Z'),
        ],
        { exemptions },
      ),
    ).toEqual(['before', 'after'])
  })

  it('leaves out a Transaction without a Price Version for its start day', () => {
    const priceVersionsOf = () => [{ validFrom: '2026-12-15' }]
    expect(
      chosen(
        [
          transaction('unpriced', '2026-12-14T12:00:00Z'),
          transaction('priced', '2026-12-15T12:00:00Z'),
        ],
        { priceVersionsOf },
      ),
    ).toEqual(['priced'])
  })

  it('goes by the Price Versions of the Tariff of the Assignment that covers the start day', () => {
    const assignments = [
      { authorizationId: 'card', validFrom: '2026-01-01', validTo: '2026-12-14', tariff: 'old' },
      { authorizationId: 'card', validFrom: '2026-12-15', validTo: null, tariff: 'new' },
    ]
    const priceVersionsOf = (assignment: { tariff?: string }) =>
      assignment.tariff === 'old' ? [{ validFrom: '2026-01-01' }] : []
    expect(
      chosen(
        [
          transaction('old-tariff', '2026-12-14T12:00:00Z'),
          transaction('tariff-without-price', '2026-12-15T12:00:00Z'),
        ],
        { assignments, priceVersionsOf },
      ),
    ).toEqual(['old-tariff'])
  })

  it('leaves out a Transaction with a quantity of zero', () => {
    expect(
      chosen([
        transaction('nothing', '2026-12-11T12:00:00Z', {
          meterStartWh: 1000,
          meterStopWh: 1000,
          citrineosTotalKwh: 0,
        }),
      ]),
    ).toEqual([])
  })

  it('leaves out a Transaction whose readings are not consistent', () => {
    expect(
      chosen([
        transaction('no-end', '2026-12-11T12:00:00Z', { meterStopWh: null }),
        transaction('backwards', '2026-12-11T12:00:00Z', { meterStartWh: 9000 }),
        transaction('contradicts', '2026-12-11T12:00:00Z', { citrineosTotalKwh: 7 }),
      ]),
    ).toEqual([])
  })

  it('holds a Transaction whose readings contradict the total once a User has released it', () => {
    expect(
      chosen([
        transaction('released', '2026-12-11T12:00:00Z', { citrineosTotalKwh: 7, released: true }),
      ]),
    ).toEqual(['released'])
  })

  it('leaves out a Transaction without an end time', () => {
    expect(chosen([transaction('endless', '2026-12-11T12:00:00Z', { endedAt: null })])).toEqual([])
  })

  it('orders the Transactions by start time', () => {
    expect(
      chosen([
        transaction('second', '2026-12-12T12:00:00Z'),
        transaction('first', '2026-12-11T12:00:00Z'),
      ]),
    ).toEqual(['first', 'second'])
  })
})

describe('the condition of a Transaction', () => {
  const assignments = [
    { authorizationId: 'card', validFrom: '2026-12-10', validTo: '2026-12-20', tariff: 'default' },
    { authorizationId: 'fleet', validFrom: '2026-12-10', validTo: null, tariff: 'fleet' },
  ]
  const exemptions = [{ authorizationId: 'card', validFrom: '2026-12-21', validTo: '2026-12-22' }]
  const priceVersions: Record<string, { validFrom: string }[]> = {
    default: [{ validFrom: '2026-12-12' }],
    fleet: [{ validFrom: '2026-12-16' }],
  }

  const condition = (
    startedAt: string,
    transaction: Partial<Parameters<typeof conditionOf>[0]> = {},
    facts: Partial<Parameters<typeof conditionOf<(typeof assignments)[number]>>[1]> = {},
  ) =>
    conditionOf(
      {
        authorizationId: 'card',
        startedAt: new Date(startedAt),
        endedAt: new Date(new Date(startedAt).getTime() + 60 * 60 * 1000),
        meterStartWh: 1000,
        meterStopWh: 8250,
        citrineosTotalKwh: 7.25,
        ...transaction,
      },
      {
        document: null,
        dismissed: false,
        assignments,
        exemptions,
        priceVersionsOf: (assignment: (typeof assignments)[number]) =>
          priceVersions[assignment.tariff] ?? [],
        timeZone: berlin,
        ...facts,
      },
    )

  describe('of an Archived Customer', () => {
    const archived = {
      archivedCustomer: (assignment: { authorizationId: string }) =>
        assignment.authorizationId === 'card',
    }

    it('is a Transaction of an Archived Customer when its Assignment is one of such a Customer', () => {
      expect(condition('2026-12-15T12:00:00Z', {}, archived)).toBe('ofArchivedCustomer')
      // Of another Customer, who is not archived.
      expect(condition('2026-12-17T12:00:00Z', { authorizationId: 'fleet' }, archived)).toBe(
        'uninvoiced',
      )
    })

    it('is one whether it is held or has no price, since neither is settled for such a Customer', () => {
      expect(condition('2026-12-15T12:00:00Z', { meterStopWh: null }, archived)).toBe(
        'ofArchivedCustomer',
      )
      expect(condition('2026-12-11T12:00:00Z', {}, archived)).toBe('ofArchivedCustomer')
    })

    it('stays what needs no action: on a valid issued document, dismissed, zero quantity', () => {
      const at = '2026-12-15T12:00:00Z'
      expect(condition(at, {}, { ...archived, document: 'issued' })).toBe('onIssuedDocument')
      expect(condition(at, {}, { ...archived, dismissed: true })).toBe('dismissed')
      expect(condition(at, { meterStopWh: 1000, citrineosTotalKwh: 0 }, archived)).toBe(
        'zeroQuantity',
      )
    })

    it('is unassigned outside the ended Assignment', () => {
      expect(condition('2026-12-23T12:00:00Z', {}, archived)).toBe('unassigned')
    })
  })

  it('is uninvoiced when the Transaction is assigned, has a price and is on no Invoice', () => {
    expect(condition('2026-12-15T12:00:00Z')).toBe('uninvoiced')
  })

  it('is unassigned when no Assignment and no Exemption covers the start day', () => {
    expect(condition('2026-12-09T12:00:00Z')).toBe('unassigned')
    expect(condition('2026-12-23T12:00:00Z')).toBe('unassigned')
    expect(condition('2026-12-15T12:00:00Z', { authorizationId: 'other' })).toBe('unassigned')
  })

  it('is unassigned when the Transaction has no Authorization', () => {
    expect(condition('2026-12-15T12:00:00Z', { authorizationId: null })).toBe('unassigned')
  })

  it('goes by the start day in the time zone of the instance', () => {
    // 23:30 in Berlin on the day before the Assignment starts.
    expect(condition('2026-12-09T22:30:00Z')).toBe('unassigned')
    // 00:30 in Berlin on its first day.
    expect(condition('2026-12-09T23:30:00Z')).toBe('notPriceable')
  })

  it('is exempt when an Exemption covers the start day', () => {
    expect(condition('2026-12-21T12:00:00Z')).toBe('exempt')
  })

  it('is not priceable without a Price Version for the start day', () => {
    expect(condition('2026-12-11T12:00:00Z')).toBe('notPriceable')
  })

  it('goes by the Price Versions of the Tariff that applies to the Assignment', () => {
    expect(condition('2026-12-15T12:00:00Z', { authorizationId: 'fleet' })).toBe('notPriceable')
    expect(condition('2026-12-16T12:00:00Z', { authorizationId: 'fleet' })).toBe('uninvoiced')
  })

  it('is not priceable without an end time, whose day would decide the VAT rate', () => {
    expect(condition('2026-12-15T12:00:00Z', { endedAt: null })).toBe('notPriceable')
  })

  describe('under a receipt-only Assignment', () => {
    // The Assignment of "fleet" is receipt-only; its Cost Basis has a value from 16 December on.
    const receiptOnly = (startedAt: string, transaction = {}, facts = {}) =>
      condition(
        startedAt,
        { authorizationId: 'fleet', ...transaction },
        {
          valuedByCostBasis: (assignment: (typeof assignments)[number], startDay: string) =>
            assignment.authorizationId === 'fleet' ? startDay >= '2026-12-16' : undefined,
          // A Tariff never prices it: Price Versions that would are not asked.
          priceVersionsOf: () => [{ validFrom: '2026-01-01' }],
          ...facts,
        },
      )

    it('is an Unreceipted Transaction when its Cost Basis values it, never an Uninvoiced one', () => {
      expect(receiptOnly('2026-12-16T12:00:00Z')).toBe('unreceipted')
    })

    it('is not priceable when the Cost Basis has no value for its start day', () => {
      expect(receiptOnly('2026-12-15T12:00:00Z')).toBe('notPriceable')
    })

    it('needs no end time, since no VAT rate hangs on its day', () => {
      expect(receiptOnly('2026-12-16T12:00:00Z', { endedAt: null })).toBe('unreceipted')
    })

    it('is held, zero quantity or dismissed like any other', () => {
      expect(receiptOnly('2026-12-16T12:00:00Z', { meterStopWh: null })).toBe('held')
      expect(receiptOnly('2026-12-16T12:00:00Z', { meterStopWh: 1000, citrineosTotalKwh: 0 })).toBe(
        'zeroQuantity',
      )
      expect(receiptOnly('2026-12-16T12:00:00Z', {}, { dismissed: true })).toBe('dismissed')
    })

    it('leaves the Transactions of an invoiced Assignment as they are', () => {
      expect(receiptOnly('2026-12-15T12:00:00Z', { authorizationId: 'card' })).toBe('uninvoiced')
    })
  })

  it('is zero quantity at 0 kWh, assigned or not', () => {
    const nothing = { meterStartWh: 1000, meterStopWh: 1000, citrineosTotalKwh: 0 }
    expect(condition('2026-12-15T12:00:00Z', nothing)).toBe('zeroQuantity')
    expect(condition('2026-12-09T12:00:00Z', nothing)).toBe('zeroQuantity')
  })

  it('is held when a reading is missing, the readings run backwards or they contradict the total', () => {
    expect(condition('2026-12-15T12:00:00Z', { meterStopWh: null })).toBe('held')
    expect(condition('2026-12-15T12:00:00Z', { meterStartWh: 9000 })).toBe('held')
    expect(condition('2026-12-15T12:00:00Z', { citrineosTotalKwh: 7 })).toBe('held')
    expect(condition('2026-12-09T12:00:00Z', { meterStopWh: null })).toBe('held')
  })

  it('is no longer held once released: the reading difference counts as the quantity', () => {
    const released = { citrineosTotalKwh: 7, released: true }
    expect(condition('2026-12-15T12:00:00Z', released)).toBe('uninvoiced')
    expect(condition('2026-12-09T12:00:00Z', released)).toBe('unassigned')
    expect(
      condition('2026-12-15T12:00:00Z', { ...released, meterStartWh: 1000, meterStopWh: 1000 }),
    ).toBe('zeroQuantity')
  })

  it('is dismissed once dismissed, whatever else holds', () => {
    expect(condition('2026-12-15T12:00:00Z', {}, { dismissed: true })).toBe('dismissed')
    expect(condition('2026-12-09T12:00:00Z', {}, { dismissed: true })).toBe('dismissed')
    expect(condition('2026-12-15T12:00:00Z', { meterStopWh: null }, { dismissed: true })).toBe(
      'dismissed',
    )
    expect(condition('2026-12-15T12:00:00Z', { meterStopWh: 1000 }, { dismissed: true })).toBe(
      'dismissed',
    )
  })

  it('is on a Draft while a Draft holds it', () => {
    expect(condition('2026-12-15T12:00:00Z', {}, { document: 'draft' })).toBe('onDraft')
    expect(condition('2026-12-11T12:00:00Z', {}, { document: 'draft' })).toBe('onDraft')
  })

  it('is on an issued document and nothing else while an issued Invoice holds it', () => {
    expect(condition('2026-12-15T12:00:00Z', {}, { document: 'issued' })).toBe('onIssuedDocument')
    // The Assignment may have ended since, and the readings may contradict by now.
    expect(condition('2026-12-23T12:00:00Z', {}, { document: 'issued' })).toBe('onIssuedDocument')
    expect(condition('2026-12-15T12:00:00Z', { meterStopWh: null }, { document: 'issued' })).toBe(
      'onIssuedDocument',
    )
  })
})

describe('changing an Assignment whose Transactions are on Invoices', () => {
  const issued = (day: string) => ({ day, state: 'issued' as const })
  const onDraft = (day: string) => ({ day, state: 'draft' as const })
  const period = (validFrom: string, validTo: string | null) => ({ validFrom, validTo })

  it('can be deleted while none of its Transactions is on an Invoice', () => {
    expect(assignmentChangeRefusal('delete', [])).toBeUndefined()
  })

  it('cannot be deleted once a Transaction is on an issued Invoice', () => {
    expect(assignmentChangeRefusal('delete', [issued('2026-12-15')])).toBe(
      'assignmentOnIssuedInvoice',
    )
    expect(assignmentChangeRefusal('delete', [onDraft('2026-12-10'), issued('2026-12-15')])).toBe(
      'assignmentOnIssuedInvoice',
    )
  })

  it('can be deleted while a Transaction is on a Draft: the Draft loses the line', () => {
    expect(assignmentChangeRefusal('delete', [onDraft('2026-12-15')])).toBeUndefined()
  })

  it('can be ended on the day of its last Transaction on an issued Invoice, or later', () => {
    const invoiced = [issued('2026-12-12'), issued('2026-12-15')]
    expect(assignmentChangeRefusal(period('2026-12-10', '2026-12-15'), invoiced)).toBeUndefined()
    expect(assignmentChangeRefusal(period('2026-12-10', '2026-12-31'), invoiced)).toBeUndefined()
    expect(assignmentChangeRefusal(period('2026-12-10', null), invoiced)).toBeUndefined()
  })

  it('cannot be ended before the day of its last Transaction on an issued Invoice', () => {
    expect(
      assignmentChangeRefusal(period('2026-12-10', '2026-12-14'), [
        issued('2026-12-12'),
        issued('2026-12-15'),
      ]),
    ).toBe('assignmentLeavesIssuedTransaction')
  })

  it('cannot start after the day of its first Transaction on an issued Invoice', () => {
    const invoiced = [issued('2026-12-12'), issued('2026-12-15')]
    expect(assignmentChangeRefusal(period('2026-12-13', null), invoiced)).toBe(
      'assignmentLeavesIssuedTransaction',
    )
    expect(assignmentChangeRefusal(period('2026-12-12', null), invoiced)).toBeUndefined()
  })

  it('can leave a Transaction that is on a Draft: the Draft loses the line', () => {
    expect(
      assignmentChangeRefusal(period('2026-12-10', '2026-12-14'), [onDraft('2026-12-15')]),
    ).toBeUndefined()
  })

  it('is refused for the issued Invoice when it leaves both', () => {
    expect(
      assignmentChangeRefusal(period('2026-12-10', '2026-12-11'), [
        onDraft('2026-12-12'),
        issued('2026-12-15'),
      ]),
    ).toBe('assignmentLeavesIssuedTransaction')
  })
})

describe('VAT added to a net sum', () => {
  it('adds 19.00 VAT to 100.00 at 19 %, which gives 119.00 gross', () => {
    expect(addVat(10_000, 1900)).toEqual({ vatCents: 1900, grossCents: 11_900 })
  })

  it('rounds the VAT commercially', () => {
    // 3.31 * 0.19 = 0.6289
    expect(addVat(331, 1900)).toEqual({ vatCents: 63, grossCents: 394 })
    // 0.50 * 0.19 = 0.095
    expect(addVat(50, 1900)).toEqual({ vatCents: 10, grossCents: 60 })
  })

  it('is not what the same sum includes as a gross sum', () => {
    // Added to 3.31 it is 0.63; extracted from 3.31 it is 0.53.
    expect(addVat(331, 1900).vatCents).toBe(63)
    expect(extractVat(331, 1900).vatCents).toBe(53)
  })

  it('is added once to the sum, not per line', () => {
    // Two lines of 0.02 each would carry 0 VAT each; their sum carries 0.01.
    expect(addVat(2, 1900).vatCents).toBe(0)
    expect(addVat(4, 1900)).toEqual({ vatCents: 1, grossCents: 5 })
  })
})

describe('why a line of a Draft has no amount', () => {
  const readings = { meterStartWh: 1000, meterStopWh: 6000, citrineosTotalKwh: 5 }

  it('is the hold of its Transaction where that is held', () => {
    expect(lineBlockOf({ ...readings, meterStopWh: null })).toEqual({
      reason: 'held',
      hold: 'readingMissing',
    })
  })

  it('is the missing price where the Transaction has a billed quantity', () => {
    expect(lineBlockOf(readings)).toEqual({ reason: 'noPrice' })
  })

  it('is the missing price where a held Transaction was released', () => {
    expect(lineBlockOf({ ...readings, citrineosTotalKwh: 9, released: true })).toEqual({
      reason: 'noPrice',
    })
  })
})
