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
 * The Customers "Create Drafts for a period" creates Drafts for: those with
 * Uninvoiced Transactions in the period, each with its own, in the order of
 * the Customers' first Assignments as given. Which Drafts a Customer gets of
 * them is decided by Tax Regime and Price Kind (`draftPlans`).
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
}): { customerId: string; transactions: T[] }[] {
  return [...Map.groupBy(input.assignments, (assignment) => assignment.customerId)]
    .map(([customerId, assignments]) => ({
      customerId,
      transactions: transactionsForDraft({ ...input, assignments }),
    }))
    .filter((draft) => draft.transactions.length > 0)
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
 * "Issue all" (spec section 7.2): issues the Drafts it covers one after
 * another, each as its own Issue. One that is refused when its turn comes,
 * because it changed or went since it was looked at, is skipped as well; any
 * other failure ends the act.
 */
export async function issueCovered(
  drafts: readonly { id: string; issueBlockedBy: readonly string[] }[],
  issue: (id: string) => Promise<unknown>,
  isRefusal: (error: unknown) => boolean,
): Promise<{ issued: string[]; skipped: string[] }> {
  const { covered, skipped } = issueAllCovers(drafts)
  const issued: string[] = []
  for (const id of covered) {
    try {
      await issue(id)
      issued.push(id)
    } catch (error) {
      if (!isRefusal(error)) throw error
      skipped.push(id)
    }
  }
  return { issued, skipped }
}

/**
 * One item of the pre-check: something a User should fix before creating the
 * Drafts for a period, and may leave as it is (spec section 7.1).
 */
export type PreCheckItem =
  | { kind: 'unassigned' | 'held' | 'noPriceVersion'; transactions: number }
  | {
      kind: 'noCostBasisValue' | 'ofArchivedCustomer'
      transactions: number
      customers: { id: string; name: string }[]
    }
  | { kind: 'bareTokenLabel'; authorizations: { id: string; tokenValue: string }[] }
  | { kind: 'noIban'; drafts: number }
  | { kind: 'meteringStatement'; stations: PreCheckStation[] }
  | { kind: 'receiptMeteringStatement'; stations: PreCheckStation[] }
  | { kind: 'taxRegimeSwitch'; switchDays: Day[]; customers: { id: string; name: string }[] }

type PreCheckStation = { name: string; meteringStatement: MeteringStatement }

/** The Stations among these whose Metering Statement warns, each once, in the order of their names. */
function stationsWhere(
  lines: readonly { station: PreCheckStation }[],
  warns: (statement: MeteringStatement) => boolean,
): PreCheckStation[] {
  const stations = new Map<string, PreCheckStation>()
  for (const { station } of lines) {
    if (warns(station.meteringStatement)) {
      stations.set(station.name, {
        name: station.name,
        meteringStatement: station.meteringStatement,
      })
    }
  }
  return [...stations.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * The pre-check for a period, in the order of spec section 7.1. The Labels
 * and Metering Statements looked at are those of the Transactions the Drafts
 * of the period hold or will hold, Invoice Drafts and Charging Receipt Drafts
 * each with their own threshold; nothing is said of a Transaction that
 * reaches no Draft anyway.
 */
export function preCheckOf(facts: {
  /** The Transactions whose start day lies in the period. */
  transactions: readonly {
    condition: TransactionCondition
    authorization: { id: string; tokenValue: string; label: string } | null
    station: PreCheckStation
    /** A receipt-only Assignment covers its start day: it belongs on a Charging Receipt. */
    receiptOnly: boolean
    /** The Customer whose Assignment covers its start day. */
    customer: { id: string; name: string } | null
  }[]
  /** The Operator has stored an IBAN. */
  ibanStored: boolean
  /** How many Invoice Drafts of the period, existing or about to be created, have a positive total. */
  draftsWithPositiveTotal: number
  /**
   * The days in the period on which the Tax Regime switches, and the
   * Customers who get a Draft on either side of one.
   */
  taxRegimeSwitch: { switchDays: Day[]; customers: { id: string; name: string }[] }
}): PreCheckItem[] {
  const items: PreCheckItem[] = []
  const where = (condition: TransactionCondition, receiptOnly?: boolean) =>
    facts.transactions.filter(
      (t) =>
        t.condition === condition && (receiptOnly === undefined || t.receiptOnly === receiptOnly),
    )
  const count = (kind: 'unassigned' | 'held' | 'noPriceVersion', transactions: number) => {
    if (transactions > 0) items.push({ kind, transactions })
  }
  count('unassigned', where('unassigned').length)
  count('held', where('held').length)
  count('noPriceVersion', where('notPriceable', false).length)
  const withCustomers = (
    kind: 'noCostBasisValue' | 'ofArchivedCustomer',
    found: typeof facts.transactions,
  ) => {
    if (found.length === 0) return
    const customers = new Map(
      found.flatMap(({ customer }) => (customer ? [[customer.id, customer] as const] : [])),
    )
    items.push({
      kind,
      transactions: found.length,
      customers: [...customers.values()].sort((a, b) => a.name.localeCompare(b.name)),
    })
  }
  withCustomers('noCostBasisValue', where('notPriceable', true))
  // Nothing is created for an Archived Customer: restore it, or dismiss the Transaction.
  withCustomers('ofArchivedCustomer', where('ofArchivedCustomer'))

  // What the Drafts of the period hold or will hold, by the kind of document.
  const invoiceLines = [...where('uninvoiced'), ...where('onDraft', false)]
  const receiptLines = [...where('unreceipted'), ...where('onDraft', true)]
  const bare = new Map<string, { id: string; tokenValue: string }>()
  for (const { authorization } of [...invoiceLines, ...receiptLines]) {
    if (authorization && authorization.label === authorization.tokenValue) {
      bare.set(authorization.id, { id: authorization.id, tokenValue: authorization.tokenValue })
    }
  }
  if (bare.size > 0) items.push({ kind: 'bareTokenLabel', authorizations: [...bare.values()] })

  if (!facts.ibanStored && facts.draftsWithPositiveTotal > 0) {
    items.push({ kind: 'noIban', drafts: facts.draftsWithPositiveTotal })
  }

  const unsigned = stationsWhere(invoiceLines, (statement) => statement !== 'signedRecords')
  if (unsigned.length > 0) items.push({ kind: 'meteringStatement', stations: unsigned })
  const unstated = stationsWhere(receiptLines, (statement) => statement === 'notStated')
  if (unstated.length > 0) items.push({ kind: 'receiptMeteringStatement', stations: unstated })
  if (facts.taxRegimeSwitch.customers.length > 0) {
    items.push({ kind: 'taxRegimeSwitch', ...facts.taxRegimeSwitch })
  }
  return items
}
