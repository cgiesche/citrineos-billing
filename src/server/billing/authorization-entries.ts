import { asc, eq } from 'drizzle-orm'
import type { PeriodConflict } from '../../shared/refusals.ts'
import { refuse, refuseOverlap } from '../api/trpc.ts'
import type { Database } from '../db/client.ts'
import { assignments, authorizations, customers, exemptions } from '../db/schema.ts'
import { conflictingEntry, type DayRange } from './rules.ts'

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

/** The database, or a transaction on it. */
type Db = Database | Transaction

/** An Assignment or an Exemption of an Authorization: what occupies its days. */
export type AuthorizationEntry = PeriodConflict & {
  id: string
  authorizationId: string
  /** The Customer of an Assignment. */
  customerId: string | null
}

/**
 * The Assignments and Exemptions of one Authorization, or of all of them,
 * from the earliest on.
 */
export async function authorizationEntries(
  db: Db,
  authorizationId?: string,
): Promise<AuthorizationEntry[]> {
  const assigned = await db
    .select({
      id: assignments.id,
      authorizationId: assignments.authorizationId,
      validFrom: assignments.validFrom,
      validTo: assignments.validTo,
      customerId: assignments.customerId,
      customerName: customers.name,
    })
    .from(assignments)
    .innerJoin(customers, eq(customers.id, assignments.customerId))
    .where(authorizationId ? eq(assignments.authorizationId, authorizationId) : undefined)
    .orderBy(asc(assignments.validFrom))
  const exempt = await db
    .select()
    .from(exemptions)
    .where(authorizationId ? eq(exemptions.authorizationId, authorizationId) : undefined)
    .orderBy(asc(exemptions.validFrom))
  return [
    ...assigned.map((entry) => ({ kind: 'assignment' as const, ...entry })),
    ...exempt.map((entry) => ({
      kind: 'exemption' as const,
      ...entry,
      customerId: null,
      customerName: null,
    })),
  ].sort((a, b) => a.validFrom.localeCompare(b.validFrom))
}

/**
 * Makes sure a period can be written for an Authorization: refuses when the
 * Authorization does not exist, or when the period overlaps another of its
 * Assignments and Exemptions, naming that entry. It holds the Authorization
 * locked until the transaction ends, so that no other entry slips in. The
 * entry being changed is passed as `changing` and does not count.
 */
export async function claimPeriod(
  tx: Transaction,
  authorizationId: string,
  period: DayRange,
  changing?: { id: string },
): Promise<void> {
  const [authorization] = await tx
    .select({ id: authorizations.id })
    .from(authorizations)
    .where(eq(authorizations.id, authorizationId))
    .for('no key update')
  if (!authorization) refuse('notFound')
  const others = (await authorizationEntries(tx, authorizationId)).filter(
    (entry) => entry.id !== changing?.id,
  )
  const conflict = conflictingEntry(period, others)
  if (conflict) {
    refuseOverlap({
      kind: conflict.kind,
      validFrom: conflict.validFrom,
      validTo: conflict.validTo,
      customerName: conflict.customerName,
    })
  }
}
