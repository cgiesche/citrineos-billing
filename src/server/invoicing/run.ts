import type { TransactionCondition } from '../../shared/conditions.ts'
import type { MeteringStatement } from '../../shared/metering-statement.ts'
import {
  type AssignmentPeriod,
  type Day,
  type MeterReadings,
  type Period,
  transactionsForDraft,
} from '../billing/rules.ts'

/**
 * The rules of the Invoicing run that need no database (spec section 7):
 * which Customers get a Draft for a period, what the pre-check lists, and
 * which Drafts "Issue all" covers.
 */

/**
 * The Drafts "Create Drafts for a period" creates: one per Customer with
 * Uninvoiced Transactions in the period, in the order of the Customers'
 * first Assignments as given. A Customer who already has a Draft for that
 * very period gets no second one: that Draft shows a hint and its refresh
 * pulls the Transactions in (spec section 5.1).
 */
export function draftsForPeriod<
  T extends MeterReadings & {
    authorizationId: string | null
    startedAt: Date
    endedAt: Date | null
  },
  A extends AssignmentPeriod & { customerId: string },
>(input: {
  /** Transactions on no Draft and no issued Invoice that are not dismissed. */
  transactions: readonly T[]
  /** The Assignments of the Customers in question. */
  assignments: readonly A[]
  exemptions: readonly AssignmentPeriod[]
  /** The Price Versions of the Tariff that applies to an Assignment. */
  priceVersionsOf: (assignment: A) => readonly { validFrom: Day }[]
  period: Period
  timeZone: string
  /** The Drafts there are. */
  drafts: readonly { customerId: string; period: Period }[]
}): { customerId: string; transactions: T[] }[] {
  const { period, drafts } = input
  return [...Map.groupBy(input.assignments, (assignment) => assignment.customerId)]
    .filter(
      ([customerId]) =>
        !drafts.some(
          (draft) =>
            draft.customerId === customerId &&
            draft.period.from === period.from &&
            draft.period.to === period.to,
        ),
    )
    .map(([customerId, assignments]) => ({
      customerId,
      transactions: transactionsForDraft({ ...input, assignments }),
    }))
    .filter((draft) => draft.transactions.length > 0)
}

/**
 * The periods of the Drafts a run creates: the period itself, cut at every
 * day in it on which the Tax Regime switches, since an Invoice lies within
 * one Tax Regime. A switch day begins a period (spec sections 5.4 and 7.1).
 */
export function periodsByTaxRegime(
  period: Period,
  /** The code of the Tax Regime in force on a day. */
  regimeOn: (day: Day) => string,
  /** The days from which the Operator chose a Tax Regime. */
  settingDays: readonly Day[],
): Period[] {
  const periods: Period[] = []
  let from = period.from
  for (const day of [...settingDays].sort()) {
    if (day <= from || day > period.to || regimeOn(day) === regimeOn(from)) continue
    periods.push({ from, to: dayBefore(day) })
    from = day
  }
  return [...periods, { from, to: period.to }]
}

function dayBefore(day: Day): Day {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() - 1)
  return date.toISOString().slice(0, 10)
}

/**
 * What "Issue all" covers: every Draft without missing data. A Draft that
 * lacks something, a blocked line included, is skipped (spec section 7.2).
 */
export function issueAllCovers(
  drafts: readonly { id: string; issueBlockedBy: readonly string[] }[],
): { covered: string[]; skipped: string[] } {
  const ids = (blocked: boolean) =>
    drafts.filter((draft) => draft.issueBlockedBy.length > 0 === blocked).map((draft) => draft.id)
  return { covered: ids(false), skipped: ids(true) }
}

/**
 * One item of the pre-check: something a User should fix before creating the
 * Drafts for a period, and may leave as it is (spec section 7.1).
 */
export type PreCheckItem =
  | { kind: 'unassigned' | 'held' | 'noPriceVersion'; transactions: number }
  | { kind: 'bareTokenLabel'; authorizations: { id: string; tokenValue: string }[] }
  | { kind: 'noIban'; drafts: number }
  | { kind: 'meteringStatement'; stations: PreCheckStation[] }
  | { kind: 'taxRegimeSwitch'; switchDays: Day[]; customers: { id: string; name: string }[] }

type PreCheckStation = { name: string; meteringStatement: MeteringStatement }

/** The conditions that put a Transaction on a Draft of the period, or leave it on one. */
const onDraftOfPeriod: readonly TransactionCondition[] = ['uninvoiced', 'onDraft']

/**
 * The pre-check for a period, in the order of spec section 7.1. The Labels
 * and Metering Statements looked at are those of the Transactions the Drafts
 * of the period hold or will hold; nothing is said of a Transaction that
 * reaches no Draft anyway.
 */
export function preCheckOf(facts: {
  /** The Transactions whose start day lies in the period. */
  transactions: readonly {
    condition: TransactionCondition
    authorization: { id: string; tokenValue: string; label: string } | null
    station: PreCheckStation
  }[]
  /** The Operator has stored an IBAN. */
  ibanStored: boolean
  /** How many Drafts of the period, existing or about to be created, have a positive total. */
  draftsWithPositiveTotal: number
  /**
   * The days in the period on which the Tax Regime switches, and the
   * Customers who get a Draft on either side of one.
   */
  taxRegimeSwitch: { switchDays: Day[]; customers: { id: string; name: string }[] }
}): PreCheckItem[] {
  const items: PreCheckItem[] = []
  const count = (
    kind: 'unassigned' | 'held' | 'noPriceVersion',
    condition: TransactionCondition,
  ) => {
    const transactions = facts.transactions.filter((t) => t.condition === condition).length
    if (transactions > 0) items.push({ kind, transactions })
  }
  count('unassigned', 'unassigned')
  count('held', 'held')
  count('noPriceVersion', 'notPriceable')

  const lines = facts.transactions.filter((t) => onDraftOfPeriod.includes(t.condition))
  const bare = new Map<string, { id: string; tokenValue: string }>()
  for (const { authorization } of lines) {
    if (authorization && authorization.label === authorization.tokenValue) {
      bare.set(authorization.id, { id: authorization.id, tokenValue: authorization.tokenValue })
    }
  }
  if (bare.size > 0) items.push({ kind: 'bareTokenLabel', authorizations: [...bare.values()] })

  if (!facts.ibanStored && facts.draftsWithPositiveTotal > 0) {
    items.push({ kind: 'noIban', drafts: facts.draftsWithPositiveTotal })
  }

  const stations = new Map<string, PreCheckStation>()
  for (const { station } of lines) {
    if (station.meteringStatement !== 'signedRecords') {
      stations.set(station.name, {
        name: station.name,
        meteringStatement: station.meteringStatement,
      })
    }
  }
  if (stations.size > 0) {
    items.push({
      kind: 'meteringStatement',
      stations: [...stations.values()].sort((a, b) => a.name.localeCompare(b.name)),
    })
  }
  if (facts.taxRegimeSwitch.customers.length > 0) {
    items.push({ kind: 'taxRegimeSwitch', ...facts.taxRegimeSwitch })
  }
  return items
}
