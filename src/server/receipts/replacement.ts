import type { Period } from '../billing/rules.ts'

/**
 * When a Charging Receipt is a replacement (spec section 5.6, ADR 0006): it
 * is issued for the same Assignment and the same Receipt Period as a
 * withdrawn one, and prints which one it replaces. Needs no database.
 */

/** A withdrawn Charging Receipt, and whether an issued one names it as replaced already. */
export type WithdrawnReceipt = {
  id: string
  assignmentId: string
  /** The Receipt Period. */
  period: Period
  withdrawnAt: Date
  replaced: boolean
}

/**
 * The withdrawn Charging Receipt a Charging Receipt replaces, or nothing
 * where it is no replacement. A withdrawn Charging Receipt is replaced once:
 * a further Charging Receipt for the Assignment and period stands beside the
 * replacement. Where several stand unreplaced it is the one withdrawn last.
 */
export function replacedReceipt<W extends WithdrawnReceipt>(
  receipt: { assignmentId: string; period: Period },
  withdrawn: readonly W[],
): W | undefined {
  return withdrawn
    .filter(
      (each) =>
        !each.replaced &&
        each.assignmentId === receipt.assignmentId &&
        each.period.from === receipt.period.from &&
        each.period.to === receipt.period.to,
    )
    .sort((a, b) => b.withdrawnAt.getTime() - a.withdrawnAt.getTime())[0]
}
