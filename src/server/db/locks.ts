import { inArray, sql } from 'drizzle-orm'
import type { Db } from './client.ts'
import { transactions } from './schema.ts'

/**
 * The one order in which an act takes what it holds until its transaction
 * ends: first the copy as a whole, then single Transactions, then Drafts.
 * The sync, a dismissal and a release go that way by themselves; an Issue
 * and a Draft refresh, which begin at a Draft, take the first two here
 * before they hold their Draft. Two acts that keep to it never wait for each
 * other in a circle.
 */

const COPY = sql`hashtext('citrineos-billing:copy')`

/**
 * Held by the sync while it changes the copy of the Transactions and looks
 * for Discrepancies. It waits for every Issue under way: what that Issue
 * froze is then compared, not updated (spec section 3.4).
 */
export async function holdCopyForSync(tx: Db): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${COPY})`)
}

/**
 * Held by an Issue from its first statement: the copy it freezes does not
 * change until the Issue is done. Many Issues hold it at once; a sync that
 * changes the copy waits for them, and they wait for it.
 */
export async function holdCopyForIssue(tx: Db): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock_shared(${COPY})`)
}

/**
 * Holds Transactions a Draft is about to take, before the Draft itself is
 * held: a dismissal or a release under way, which holds its Transaction and
 * then the Drafts, is waited for here and not with the Draft in hand.
 * Returns the ones held.
 */
export async function holdTransactions(tx: Db, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const held = await tx
    .select({ id: transactions.id })
    .from(transactions)
    .where(inArray(transactions.id, [...ids]))
    .orderBy(transactions.id)
    .for('key share')
  return new Set(held.map((transaction) => transaction.id))
}
