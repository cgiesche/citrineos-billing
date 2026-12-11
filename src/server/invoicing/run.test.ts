import { describe, expect, it } from 'vitest'
import { draftsForPeriod, issueAllCovers, issueCovered, preCheckOf } from './run.ts'

const berlin = 'Europe/Berlin'
const november = { from: '2026-11-01', to: '2026-11-30' }

const charge = (id: string, authorizationId: string, startedAt: string) => ({
  id,
  authorizationId,
  startedAt: new Date(startedAt),
  endedAt: new Date(new Date(startedAt).getTime() + 60 * 60 * 1000),
  meterStartWh: 1000,
  meterStopWh: 6000,
  citrineosTotalKwh: 5,
})

const assigned = (
  customerId: string,
  authorizationId: string,
  validFrom = '2026-01-01',
): {
  customerId: string
  authorizationId: string
  validFrom: string
  validTo: string | null
  tariffId: string | null
} => ({ customerId, authorizationId, validFrom, validTo: null, tariffId: null })

describe('which Customers get a Draft for a period', () => {
  const rules = {
    exemptions: [],
    priceVersionsOf: () => [{ validFrom: '2026-01-01' }],
    period: november,
    timeZone: berlin,
  }
  const idsOf = (drafts: { customerId: string; transactions: { id: string }[] }[]) =>
    drafts.map((draft) => [draft.customerId, draft.transactions.map((t) => t.id)])

  it('is every Customer with an Uninvoiced Transaction in the period, each with its own', () => {
    const drafts = draftsForPeriod({
      ...rules,
      transactions: [
        charge('t2', 'card-b', '2026-11-12T10:00:00Z'),
        charge('t1', 'card-a', '2026-11-03T10:00:00Z'),
        charge('t3', 'card-a2', '2026-11-20T10:00:00Z'),
      ],
      assignments: [
        assigned('anna', 'card-a'),
        assigned('anna', 'card-a2'),
        assigned('bert', 'card-b'),
        assigned('carl', 'card-c'),
      ],
    })

    expect(idsOf(drafts)).toEqual([
      ['anna', ['t1', 't3']],
      ['bert', ['t2']],
    ])
  })

  it('leaves out a Customer whose Transactions all start outside the period', () => {
    const drafts = draftsForPeriod({
      ...rules,
      transactions: [
        // 23:30 UTC on 31 October is 1 November in Berlin, 23:30 UTC on 30 November is 1 December.
        charge('first-day', 'card-a', '2026-10-31T23:30:00Z'),
        charge('next-month', 'card-b', '2026-11-30T23:30:00Z'),
      ],
      assignments: [assigned('anna', 'card-a'), assigned('bert', 'card-b')],
    })

    expect(idsOf(drafts)).toEqual([['anna', ['first-day']]])
  })

  it('leaves out a Customer whose Transactions are held, without a price or exempt', () => {
    const drafts = draftsForPeriod({
      ...rules,
      transactions: [
        { ...charge('held', 'card-a', '2026-11-03T10:00:00Z'), meterStopWh: null },
        charge('no-price', 'card-b', '2026-11-03T10:00:00Z'),
        charge('exempt', 'card-c', '2026-11-03T10:00:00Z'),
        charge('fine', 'card-d', '2026-11-03T10:00:00Z'),
      ],
      assignments: [
        assigned('anna', 'card-a'),
        { ...assigned('bert', 'card-b'), tariffId: 'empty' },
        assigned('carl', 'card-c', '2026-12-01'),
        assigned('dora', 'card-d'),
      ],
      exemptions: [{ authorizationId: 'card-c', validFrom: '2026-11-01', validTo: '2026-11-30' }],
      priceVersionsOf: (assignment: { tariffId: string | null }) =>
        assignment.tariffId === 'empty' ? [] : [{ validFrom: '2026-01-01' }],
    })

    expect(idsOf(drafts)).toEqual([['dora', ['fine']]])
  })

  it('gives a Transaction to the Customer whose Assignment covers its start day', () => {
    const drafts = draftsForPeriod({
      ...rules,
      transactions: [
        charge('early', 'card-a', '2026-11-05T10:00:00Z'),
        charge('late', 'card-a', '2026-11-25T10:00:00Z'),
      ],
      assignments: [
        { ...assigned('anna', 'card-a'), validTo: '2026-11-15' },
        assigned('bert', 'card-a', '2026-11-16'),
      ],
    })

    expect(idsOf(drafts)).toEqual([
      ['anna', ['early']],
      ['bert', ['late']],
    ])
  })
})

describe('which Drafts "Issue all" covers', () => {
  it('is every Draft without missing data; the others are skipped', () => {
    expect(
      issueAllCovers([
        { id: 'complete', issueBlockedBy: [] },
        { id: 'no-address', issueBlockedBy: ['customerAddress'] },
        { id: 'blocked-line', issueBlockedBy: ['lineWithoutAmount'] },
        { id: 'complete-too', issueBlockedBy: [] },
      ]),
    ).toEqual({
      covered: ['complete', 'complete-too'],
      skipped: ['no-address', 'blocked-line'],
    })
  })

  it('covers nothing where there is no Draft', () => {
    expect(issueAllCovers([])).toEqual({ covered: [], skipped: [] })
  })
})

describe('"Issue all"', () => {
  class Refused extends Error {}
  const refused = (error: unknown) => error instanceof Refused

  it('issues the covered Drafts one after another, and skips one that is refused when its turn comes', async () => {
    const asked: string[] = []
    const outcome = await issueCovered(
      [
        { id: 'first', issueBlockedBy: [] },
        { id: 'no-address', issueBlockedBy: ['customerAddress'] },
        { id: 'gone-meanwhile', issueBlockedBy: [] },
        { id: 'last', issueBlockedBy: [] },
      ],
      async (id) => {
        asked.push(id)
        if (id === 'gone-meanwhile') throw new Refused()
      },
      refused,
    )

    expect(asked).toEqual(['first', 'gone-meanwhile', 'last'])
    expect(outcome).toEqual({
      issued: ['first', 'last'],
      skipped: ['no-address', 'gone-meanwhile'],
    })
  })

  it('does not swallow a failure that is no refusal', async () => {
    await expect(
      issueCovered(
        [{ id: 'first', issueBlockedBy: [] }],
        async () => {
          throw new Error('the database is gone')
        },
        refused,
      ),
    ).rejects.toThrow('the database is gone')
  })
})

describe('the pre-check for a period', () => {
  const named = { id: 'card-a', tokenValue: '04A1', label: 'Dienstwagen' }
  const bare = { id: 'card-b', tokenValue: '04B2', label: '04B2' }
  const signed = { name: 'Hof 1', meteringStatement: 'signedRecords' as const }
  const assessed = { name: 'Hof 2', meteringStatement: 'conformityAssessedMeter' as const }
  const unstated = { name: 'Hof 3', meteringStatement: 'notStated' as const }
  type Fact = Parameters<typeof preCheckOf>[0]['transactions'][number]
  const transaction = (
    condition: Fact['condition'],
    change: Partial<Omit<Fact, 'condition'>> = {},
  ): Fact => ({
    condition,
    authorization: named,
    station: signed,
    receiptOnly: false,
    customer: null,
    ...change,
  })
  const facts = {
    transactions: [],
    ibanStored: true,
    draftsWithPositiveTotal: 0,
    taxRegimeSwitch: { switchDays: [], customers: [] },
  }

  it('is empty when nothing should be fixed first', () => {
    expect(
      preCheckOf({
        ...facts,
        transactions: [
          transaction('uninvoiced'),
          transaction('onDraft'),
          transaction('onIssuedDocument', { authorization: bare, station: unstated }),
          transaction('dismissed', { authorization: bare, station: unstated }),
          transaction('exempt', { authorization: bare, station: unstated }),
          transaction('zeroQuantity'),
        ],
        draftsWithPositiveTotal: 2,
      }),
    ).toEqual([])
  })

  it('lists the Transactions of an Archived Customer, with the Customers', () => {
    const erika = { id: 'erika', name: 'Erika Mustermann' }
    const anton = { id: 'anton', name: 'Anton Beispiel' }
    expect(
      preCheckOf({
        ...facts,
        transactions: [
          transaction('ofArchivedCustomer', { customer: erika }),
          transaction('ofArchivedCustomer', { customer: anton }),
          transaction('ofArchivedCustomer', { customer: erika }),
          transaction('onIssuedDocument', { customer: erika }),
        ],
      }),
    ).toEqual([{ kind: 'ofArchivedCustomer', transactions: 3, customers: [anton, erika] }])
  })

  it('counts Unassigned Transactions, Held Transactions and those without a Price Version', () => {
    expect(
      preCheckOf({
        ...facts,
        transactions: [
          transaction('unassigned'),
          transaction('unassigned', { authorization: null }),
          transaction('held'),
          transaction('notPriceable'),
          transaction('notPriceable'),
          transaction('notPriceable'),
        ],
      }),
    ).toEqual([
      { kind: 'unassigned', transactions: 2 },
      { kind: 'held', transactions: 1 },
      { kind: 'noPriceVersion', transactions: 3 },
    ])
  })

  it('names each Authorization of a line whose Label is the bare token value, once', () => {
    expect(
      preCheckOf({
        ...facts,
        transactions: [
          transaction('uninvoiced', { authorization: bare }),
          transaction('onDraft', { authorization: bare }),
          transaction('uninvoiced'),
        ],
      }),
    ).toEqual([{ kind: 'bareTokenLabel', authorizations: [{ id: 'card-b', tokenValue: '04B2' }] }])
  })

  it('warns of Drafts with a positive total while no IBAN is stored', () => {
    const transactions = [transaction('uninvoiced')]
    expect(
      preCheckOf({ ...facts, transactions, ibanStored: false, draftsWithPositiveTotal: 2 }),
    ).toEqual([{ kind: 'noIban', drafts: 2 }])
    expect(
      preCheckOf({ ...facts, transactions, ibanStored: false, draftsWithPositiveTotal: 0 }),
    ).toEqual([])
  })

  it('names each Station of a line whose Metering Statement is not "signed records", once', () => {
    expect(
      preCheckOf({
        ...facts,
        transactions: [
          transaction('uninvoiced', { station: assessed }),
          transaction('onDraft', { station: unstated }),
          transaction('uninvoiced', { station: unstated }),
          transaction('uninvoiced', { station: signed }),
          transaction('held', { station: unstated }),
        ],
      }),
    ).toEqual([
      { kind: 'held', transactions: 1 },
      {
        kind: 'meteringStatement',
        stations: [
          { name: 'Hof 2', meteringStatement: 'conformityAssessedMeter' },
          { name: 'Hof 3', meteringStatement: 'notStated' },
        ],
      },
    ])
  })

  it('counts Transactions without a Cost Basis value apart from those without a Price Version, with their Customers', () => {
    const erika = { id: 'erika', name: 'Erika Mustermann' }
    const receiptOnly = { receiptOnly: true, customer: erika }
    expect(
      preCheckOf({
        ...facts,
        transactions: [
          transaction('notPriceable'),
          transaction('notPriceable', receiptOnly),
          transaction('notPriceable', receiptOnly),
          transaction('notPriceable', {
            receiptOnly: true,
            customer: { id: 'anna', name: 'Anna Beispiel' },
          }),
        ],
      }),
    ).toEqual([
      { kind: 'noPriceVersion', transactions: 1 },
      {
        kind: 'noCostBasisValue',
        transactions: 3,
        customers: [{ id: 'anna', name: 'Anna Beispiel' }, erika],
      },
    ])
  })

  it('names each Station of a Charging Receipt line whose Metering Statement is "not stated", once', () => {
    const receiptOnly = { receiptOnly: true }
    expect(
      preCheckOf({
        ...facts,
        transactions: [
          transaction('unreceipted', { ...receiptOnly, station: unstated }),
          transaction('onDraft', { ...receiptOnly, station: unstated }),
          transaction('onDraft', { ...receiptOnly, station: { ...unstated, name: 'Hof 0' } }),
          // A conformity-assessed meter is enough for a Charging Receipt.
          transaction('unreceipted', { ...receiptOnly, station: assessed }),
          transaction('unreceipted', { ...receiptOnly, station: signed }),
          // On no Draft of the period.
          transaction('notPriceable', { ...receiptOnly, customer: null, station: unstated }),
          transaction('onIssuedDocument', { ...receiptOnly, station: unstated }),
        ],
      }),
    ).toEqual([
      { kind: 'noCostBasisValue', transactions: 1, customers: [] },
      {
        kind: 'receiptMeteringStatement',
        stations: [
          { name: 'Hof 0', meteringStatement: 'notStated' },
          { name: 'Hof 3', meteringStatement: 'notStated' },
        ],
      },
    ])
  })

  it('names the Authorization of a Charging Receipt line whose Label is the bare token value', () => {
    expect(
      preCheckOf({
        ...facts,
        transactions: [transaction('unreceipted', { receiptOnly: true, authorization: bare })],
      }),
    ).toEqual([{ kind: 'bareTokenLabel', authorizations: [{ id: 'card-b', tokenValue: '04B2' }] }])
  })

  it('names the Customers who get two Drafts because of a Tax Regime switch, with the day', () => {
    const anna = { id: 'anna', name: 'Anna Beispiel' }
    expect(
      preCheckOf({ ...facts, taxRegimeSwitch: { switchDays: ['2026-11-16'], customers: [anna] } }),
    ).toEqual([{ kind: 'taxRegimeSwitch', switchDays: ['2026-11-16'], customers: [anna] }])
    // A switch that gives no Customer two Drafts is nothing to know of.
    expect(
      preCheckOf({ ...facts, taxRegimeSwitch: { switchDays: ['2026-11-16'], customers: [] } }),
    ).toEqual([])
  })
})
