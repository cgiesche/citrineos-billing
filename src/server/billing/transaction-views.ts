import { desc, eq, not } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { HoldReason, TransactionCondition } from '../../shared/conditions.ts'
import type { Db } from '../db/client.ts'
import {
  assignments,
  authorizations,
  chargingReceiptLines,
  chargingReceipts,
  customers,
  dismissals,
  exemptions,
  invoiceLines,
  invoices,
  releases,
  transactions,
  users,
} from '../db/schema.ts'
import { tariffResolution } from '../invoicing/tariffs.ts'
import type { Jurisdiction } from '../jurisdiction/jurisdiction.ts'
import { costBasisResolution } from './cost-basis-resolution.ts'
import {
  assignmentCovering,
  billedQuantityWh,
  conditionOf,
  dayOf,
  holdReasonOf,
  labelOf,
  releasable,
} from './rules.ts'

/** The latest dismissal of a Transaction; it is in force until it names who restored it. */
export type DismissalView = {
  reason: string
  /** The name of the User, as last seen. */
  dismissedBy: string
  dismissedAt: string
  restoredBy: string | null
  restoredAt: string | null
}

/**
 * What puts the quantity of a Transaction in doubt, whether it still holds
 * the Transaction back or a User has released it.
 */
export type HoldView = {
  reason: HoldReason
  /** A User can release it: both readings exist, their difference can be a quantity, and nobody has yet. */
  releasable: boolean
  /** The release in force: who accepted the reading difference as the quantity, and when. */
  release: { releasedBy: string; releasedAt: string } | null
}

export type TransactionView = {
  id: string
  citrineosTransactionId: string
  startedAt: Date
  endedAt: Date | null
  stationName: string | null
  evseId: string | null
  evseNumber: number | null
  authorization: { id: string; label: string; tokenValue: string } | null
  rawToken: string | null
  meterStartWh: number | null
  meterStopWh: number | null
  /** What CitrineOS reports as the total: shown beside a hold it causes, never billed. */
  citrineosTotalKwh: number | null
  /** The billed quantity in Wh; absent while the readings do not give one. */
  quantityWh: number | undefined
  condition: TransactionCondition
  /**
   * The Customer the Transaction is attributed to: the one frozen on its
   * issued Invoice or Charging Receipt, otherwise the one whose Assignment covers its start day.
   */
  customer: { id: string; name: string } | null
  /** A receipt-only Assignment covers its start day: its Cost Basis values it, no Tariff does. */
  receiptOnly: boolean
  dismissal: DismissalView | null
  /** Absent while the readings are consistent. */
  hold: HoldView | null
}

/**
 * Every copied Transaction with the condition it is in (spec section 2.9),
 * the latest first. Nothing is stored about a condition: it follows from the
 * copy, the Assignments and Exemptions, the Tariffs and Cost Bases, the Invoices and Charging
 * Receipts, the dismissals and the releases whenever it is asked for.
 */
export async function transactionViews(
  db: Db,
  { timeZone, jurisdiction }: { timeZone: string; jurisdiction: Jurisdiction },
): Promise<TransactionView[]> {
  const rows = await db
    .select({ transaction: transactions, authorization: authorizations })
    .from(transactions)
    .leftJoin(authorizations, eq(authorizations.id, transactions.authorizationId))
    .orderBy(desc(transactions.startedAt), desc(transactions.citrineosId))
  const assigned = await db
    .select({
      id: assignments.id,
      costBasisMethod: assignments.costBasisMethod,
      authorizationId: assignments.authorizationId,
      validFrom: assignments.validFrom,
      validTo: assignments.validTo,
      tariffId: assignments.tariffId,
      customerId: customers.id,
      customerName: customers.name,
      customerArchivedAt: customers.archivedAt,
    })
    .from(assignments)
    .innerJoin(customers, eq(customers.id, assignments.customerId))
  const exempt = await db.select().from(exemptions)
  const tariffs = await tariffResolution(db)
  const costBases = await costBasisResolution(db, jurisdiction)
  const invoiced = new Map(
    (
      await db
        .select({
          transactionId: invoiceLines.transactionId,
          state: invoices.state,
          customerId: invoices.customerId,
          buyer: invoices.buyer,
          customerName: customers.name,
        })
        .from(invoiceLines)
        .innerJoin(invoices, eq(invoices.id, invoiceLines.invoiceId))
        .innerJoin(customers, eq(customers.id, invoices.customerId))
        // A cancellation released the lines of the Invoice: its Transactions are Uninvoiced again.
        .where(not(invoiceLines.released))
    ).map((line) => [line.transactionId, line]),
  )
  // A Transaction is on an Invoice or on a Charging Receipt, never both.
  const receipted = new Map(
    (
      await db
        .select({
          transactionId: chargingReceiptLines.transactionId,
          state: chargingReceipts.state,
          customerId: customers.id,
          customer: chargingReceipts.customer,
          customerName: customers.name,
        })
        .from(chargingReceiptLines)
        .innerJoin(
          chargingReceipts,
          eq(chargingReceipts.id, chargingReceiptLines.chargingReceiptId),
        )
        .innerJoin(assignments, eq(assignments.id, chargingReceipts.assignmentId))
        .innerJoin(customers, eq(customers.id, assignments.customerId))
        .where(not(chargingReceiptLines.released))
    ).map(({ customer, ...line }) => [line.transactionId, { ...line, buyer: customer }]),
  )
  const restorers = alias(users, 'restorers')
  const dismissed = new Map<string, DismissalView>()
  const recorded = await db
    .select({
      transactionId: dismissals.transactionId,
      reason: dismissals.reason,
      dismissedBy: users.displayName,
      dismissedAt: dismissals.dismissedAt,
      restoredBy: restorers.displayName,
      restoredAt: dismissals.restoredAt,
    })
    .from(dismissals)
    .innerJoin(users, eq(users.id, dismissals.dismissedBy))
    .leftJoin(restorers, eq(restorers.id, dismissals.restoredBy))
    .orderBy(dismissals.dismissedAt)
  // The latest of a Transaction wins: an earlier one was restored before it.
  for (const { transactionId, dismissedAt, restoredAt, ...dismissal } of recorded) {
    dismissed.set(transactionId, {
      ...dismissal,
      dismissedAt: dismissedAt.toISOString(),
      restoredAt: restoredAt?.toISOString() ?? null,
    })
  }
  // A release counts for the readings it accepted, and for no others.
  const releaseKey = (transactionId: string, meterStartWh: number, meterStopWh: number) =>
    [transactionId, meterStartWh, meterStopWh].join(' ')
  const released = new Map(
    (
      await db
        .select({
          transactionId: releases.transactionId,
          meterStartWh: releases.meterStartWh,
          meterStopWh: releases.meterStopWh,
          releasedBy: users.displayName,
          releasedAt: releases.releasedAt,
        })
        .from(releases)
        .innerJoin(users, eq(users.id, releases.releasedBy))
    ).map(({ transactionId, meterStartWh, meterStopWh, releasedBy, releasedAt }) => [
      releaseKey(transactionId, meterStartWh, meterStopWh),
      { releasedBy, releasedAt: releasedAt.toISOString() },
    ]),
  )

  return rows.map(({ transaction: copy, authorization }) => {
    const release =
      copy.meterStartWh === null || copy.meterStopWh === null
        ? undefined
        : released.get(releaseKey(copy.id, copy.meterStartWh, copy.meterStopWh))
    const transaction = { ...copy, released: release !== undefined }
    const holdReason = holdReasonOf(transaction)
    const line = invoiced.get(transaction.id) ?? receipted.get(transaction.id)
    const dismissal = dismissed.get(transaction.id) ?? null
    const condition = conditionOf(transaction, {
      document: line?.state ?? null,
      dismissed: dismissal !== null && dismissal.restoredAt === null,
      assignments: assigned,
      exemptions: exempt,
      priceVersionsOf: tariffs.priceVersionsOf,
      valuedByCostBasis: costBases.valuedByCostBasis,
      archivedCustomer: (assignment) => assignment.customerArchivedAt !== null,
      timeZone,
    })
    const startDay = dayOf(transaction.startedAt, timeZone)
    const assignment = assignmentCovering(assigned, transaction.authorizationId, startDay)
    const customer = line
      ? { id: line.customerId, name: line.buyer?.name ?? line.customerName }
      : assignment
        ? { id: assignment.customerId, name: assignment.customerName }
        : null
    return {
      id: transaction.id,
      citrineosTransactionId: transaction.citrineosTransactionId,
      startedAt: transaction.startedAt,
      endedAt: transaction.endedAt,
      stationName: transaction.stationName,
      evseId: transaction.evseId,
      evseNumber: transaction.evseNumber,
      authorization: authorization && {
        id: authorization.id,
        label: labelOf(authorization),
        tokenValue: authorization.tokenValue,
      },
      rawToken: transaction.rawToken,
      meterStartWh: transaction.meterStartWh,
      meterStopWh: transaction.meterStopWh,
      citrineosTotalKwh: transaction.citrineosTotalKwh,
      quantityWh: billedQuantityWh(transaction),
      condition,
      customer,
      receiptOnly: assignment?.costBasisMethod != null,
      dismissal,
      hold: holdReason
        ? {
            reason: holdReason,
            releasable: releasable(holdReason) && !release,
            release: release ?? null,
          }
        : null,
    }
  })
}
