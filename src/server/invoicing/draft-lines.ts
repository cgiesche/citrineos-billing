import type { LineBlock } from '../../shared/conditions.ts'
import {
  type AssignmentPeriod,
  assignmentCovering,
  billedQuantityWh,
  type Day,
  dayOf,
  holdReasonOf,
  type MeterReadings,
  priceVersionFor,
} from '../billing/rules.ts'

/**
 * What a Transaction that was put on a Draft is there now (spec section 5.1):
 * off it, a line with an amount, or a blocked line with the reason.
 */
export type DraftLine = { on: false } | { on: true; blockedBy: LineBlock | null }

/**
 * Whether a Transaction is still on its Draft, and as what. The Operator's own
 * acts take it away: a dismissal, an Exemption that covers its start day, an
 * Assignment change after which no Assignment of the Draft's Customer covers
 * that day. So does a quantity of zero, which produces no line. What happens
 * to the Transaction blocks its line instead: readings that put the quantity
 * in doubt, or a price that is no longer there.
 */
export function draftLineOf<A extends AssignmentPeriod>(
  transaction: MeterReadings & {
    authorizationId: string | null
    startedAt: Date
    endedAt: Date | null
  },
  facts: {
    dismissed: boolean
    /** The Assignments of the Draft's Customer. */
    assignments: readonly A[]
    /** The Exemptions, at least those of the Transaction's Authorization. */
    exemptions: readonly AssignmentPeriod[]
    /** The Price Versions of the Tariff that applies to an Assignment. */
    priceVersionsOf: (assignment: A) => readonly { validFrom: Day }[]
    timeZone: string
  },
): DraftLine {
  if (facts.dismissed) return { on: false }
  const startDay = dayOf(transaction.startedAt, facts.timeZone)
  if (assignmentCovering(facts.exemptions, transaction.authorizationId, startDay))
    return { on: false }
  const assignment = assignmentCovering(facts.assignments, transaction.authorizationId, startDay)
  if (!assignment) return { on: false }

  const quantityWh = billedQuantityWh(transaction)
  if (quantityWh === undefined) {
    const hold = holdReasonOf(transaction)
    if (!hold) throw new Error('a Transaction without a quantity is held for a reason')
    return { on: true, blockedBy: { reason: 'held', hold } }
  }
  if (quantityWh === 0) return { on: false }
  // The end day decides the VAT rate: without an end there is no price.
  if (transaction.endedAt === null || !priceVersionFor(startDay, facts.priceVersionsOf(assignment)))
    return { on: true, blockedBy: { reason: 'noPrice' } }
  return { on: true, blockedBy: null }
}

/**
 * The lines a Draft loses, and whether it is empty afterwards and has to be
 * deleted: a Draft never exists without lines, and one that holds only
 * blocked lines is not empty.
 */
export function linesLeaving<L>(
  lines: readonly L[],
  stateOf: (line: L) => DraftLine,
): { leaving: L[]; draftEmpty: boolean } {
  const leaving = lines.filter((line) => !stateOf(line).on)
  return { leaving, draftEmpty: leaving.length === lines.length }
}
