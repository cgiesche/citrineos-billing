import { type TransactionCondition, transactionConditions } from '../../shared/conditions.ts'

/**
 * How a Customer is taken out of use (spec section 12.1, ADR 0010): deleted
 * outright while no document was ever issued to it, otherwise archived, which
 * is refused while anything of it could still reach a document.
 */
export type Removal<D, T> =
  | { kind: 'delete' }
  | {
      kind: 'archive'
      /** What keeps the Customer from being archived; both empty when nothing does. */
      blockedBy: { drafts: D[]; transactions: T[] }
    }

/** A Transaction in one of these needs no action, and holds no Customer back. */
const settled: readonly TransactionCondition[] = ['onIssuedDocument', 'dismissed', 'zeroQuantity']

/** The conditions that keep a Customer from being archived; on a Draft, the Draft itself does. */
export const blockingConditions = transactionConditions.filter(
  (condition) => condition !== 'onDraft' && !settled.includes(condition),
)

/**
 * Whether a Customer is deleted or archived, and what an archiving waits for:
 * every Draft of it, and every Transaction attributed to it that is not on a
 * valid issued document, not dismissed and not of zero quantity, so that the
 * Operator bills or dismisses each first. A Transaction on a Draft is not
 * listed beside its Draft.
 */
export function removalOf<D, T extends { condition: TransactionCondition }>(facts: {
  /** The documents ever issued to the Customer, cancelled and withdrawn ones included. */
  issuedDocuments: number
  drafts: readonly D[]
  /** The Transactions attributed to the Customer. */
  transactions: readonly T[]
}): Removal<D, T> {
  if (facts.issuedDocuments === 0) return { kind: 'delete' }
  return {
    kind: 'archive',
    blockedBy: {
      drafts: [...facts.drafts],
      transactions: facts.transactions.filter(({ condition }) =>
        blockingConditions.includes(condition),
      ),
    },
  }
}

/** Whether nothing keeps the Customer from being deleted or archived now. */
export function removable(removal: Removal<unknown, unknown>): boolean {
  return (
    removal.kind === 'delete' ||
    (removal.blockedBy.drafts.length === 0 && removal.blockedBy.transactions.length === 0)
  )
}
