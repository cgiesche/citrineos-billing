import {
  and,
  desc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  not,
  notExists,
  or,
  type SQL,
  sql,
} from 'drizzle-orm'
import { alias, type PgColumn } from 'drizzle-orm/pg-core'
import type { HoldReason, TransactionCondition } from '../../shared/conditions.ts'
import type { Page } from '../../shared/paging.ts'
import { type Paging, pageOf } from '../api/paging.ts'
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
  stations,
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
  type Day,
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

/** The time zone that decides every day, and the Jurisdiction with its Cost Bases. */
type Rules = { timeZone: string; jurisdiction: Jurisdiction }

/** Which Transactions are asked for; without anything, all of them. */
export type TransactionSelection = {
  /** The days of the start, both included. */
  from?: Day
  to?: Day
  /** Those that start before or after this period, instead of within one. */
  outside?: { from?: Day; to?: Day }
  /** The Customer it is attributed to, as `TransactionView` says. */
  customerId?: string
  authorizationId?: string
  stationId?: string
  conditions?: readonly TransactionCondition[]
}

/**
 * What a selection says in SQL. A condition is derived, not stored: here it
 * only leaves out what cannot be in it, since a document or a dismissal
 * decides before anything else does (`conditionOf`).
 */
function selected(
  db: Db,
  { from, to, outside, customerId, authorizationId, stationId, conditions }: TransactionSelection,
  timeZone: string,
): SQL | undefined {
  /** The lines that hold a Transaction, on documents of a kind. */
  const invoiceLine = (...of: (SQL | undefined)[]) =>
    db
      .select({ transactionId: invoiceLines.transactionId })
      .from(invoiceLines)
      .innerJoin(invoices, eq(invoices.id, invoiceLines.invoiceId))
      .where(and(not(invoiceLines.released), ...of))
  const receiptLine = (...of: (SQL | undefined)[]) =>
    db
      .select({ transactionId: chargingReceiptLines.transactionId })
      .from(chargingReceiptLines)
      .innerJoin(chargingReceipts, eq(chargingReceipts.id, chargingReceiptLines.chargingReceiptId))
      .innerJoin(assignments, eq(assignments.id, chargingReceipts.assignmentId))
      .where(and(not(chargingReceiptLines.released), ...of))
  const onInvoice = eq(invoiceLines.transactionId, transactions.id)
  const onReceipt = eq(chargingReceiptLines.transactionId, transactions.id)
  const onDocument = (state: 'draft' | 'issued') =>
    or(
      exists(invoiceLine(onInvoice, eq(invoices.state, state))),
      exists(receiptLine(onReceipt, eq(chargingReceipts.state, state))),
    )
  const onNoDocument = () =>
    and(notExists(invoiceLine(onInvoice)), notExists(receiptLine(onReceipt)))
  const dismissal = db
    .select({ one: sql`1` })
    .from(dismissals)
    .where(and(eq(dismissals.transactionId, transactions.id), isNull(dismissals.restoredAt)))
  const startDay = sql`(${transactions.startedAt} AT TIME ZONE ${timeZone})::date`
  const covering = (ofCustomer: string) =>
    db
      .select({ one: sql`1` })
      .from(assignments)
      .where(
        and(
          eq(assignments.authorizationId, transactions.authorizationId),
          eq(assignments.customerId, ofCustomer),
          lte(assignments.validFrom, startDay),
          or(isNull(assignments.validTo), gte(assignments.validTo, startDay)),
        ),
      )
  const possible = (condition: TransactionCondition) => {
    if (condition === 'onIssuedDocument') return onDocument('issued')
    if (condition === 'onDraft') return onDocument('draft')
    if (condition === 'dismissed') return and(onNoDocument(), exists(dismissal))
    return undefined
  }
  const decided = conditions?.map(possible)
  const others = decided?.includes(undefined)
    ? and(onNoDocument(), notExists(dismissal))
    : undefined
  return and(
    // A day of any time zone lies within a day either side of the same day in UTC: that much
    // the index can tell, the day itself only the time zone.
    from
      ? and(
          gte(transactions.startedAt, sql`(${from}::date - 1)::timestamp AT TIME ZONE 'UTC'`),
          gte(startDay, sql`${from}::date`),
        )
      : undefined,
    to
      ? and(
          lt(transactions.startedAt, sql`(${to}::date + 2)::timestamp AT TIME ZONE 'UTC'`),
          lte(startDay, sql`${to}::date`),
        )
      : undefined,
    outside
      ? (or(
          outside.from ? lt(startDay, sql`${outside.from}::date`) : undefined,
          outside.to ? gt(startDay, sql`${outside.to}::date`) : undefined,
        ) ?? sql`false`)
      : undefined,
    authorizationId ? eq(transactions.authorizationId, authorizationId) : undefined,
    stationId
      ? inArray(
          transactions.citrineosStationId,
          db.select({ id: stations.citrineosId }).from(stations).where(eq(stations.id, stationId)),
        )
      : undefined,
    customerId
      ? or(
          inArray(transactions.id, invoiceLine(eq(invoices.customerId, customerId))),
          inArray(transactions.id, receiptLine(eq(assignments.customerId, customerId))),
          and(
            // Says no more than the next line, but once for all Transactions and not for each.
            inArray(
              transactions.authorizationId,
              db
                .select({ id: assignments.authorizationId })
                .from(assignments)
                .where(eq(assignments.customerId, customerId)),
            ),
            exists(covering(customerId)),
            onNoDocument(),
          ),
        )
      : undefined,
    decided && (or(...decided, others) ?? sql`false`),
  )
}

/**
 * The selected copied Transactions, each with the condition it is in (spec
 * section 2.9), the latest first. Nothing is stored about a condition: it
 * follows from the copy, the Assignments and Exemptions, the Tariffs and Cost
 * Bases, the Invoices and Charging Receipts, the dismissals and the releases
 * whenever it is asked for.
 */
export async function transactionViews(
  db: Db,
  rules: Rules,
  selection: TransactionSelection = {},
): Promise<TransactionView[]> {
  const views = await viewsOf(db, rules, selection)
  const { conditions } = selection
  return conditions ? views.filter(({ condition }) => conditions.includes(condition)) : views
}

/**
 * One page of the selected Transactions. Only a condition has to be derived
 * before the pages can be counted; without one the database does it.
 */
export function transactionPage(
  db: Db,
  rules: Rules,
  selection: TransactionSelection,
  paging: Paging,
): Promise<Page<TransactionView>> {
  return selection.conditions
    ? transactionViews(db, rules, selection).then((all) =>
        pageOf(paging, all.length, async ({ limit, offset }) => all.slice(offset, offset + limit)),
      )
    : db
        .$count(transactions, selected(db, selection, rules.timeZone))
        .then((total) => pageOf(paging, total, (span) => viewsOf(db, rules, selection, span)))
}

/** The views of what the selection leaves in SQL, or of a span of it. */
async function viewsOf(
  db: Db,
  { timeZone, jurisdiction }: Rules,
  selection: TransactionSelection,
  span?: { limit: number; offset: number },
): Promise<TransactionView[]> {
  const where = selected(db, selection, timeZone)
  const latestFirst = [desc(transactions.startedAt), desc(transactions.citrineosId)]
  const asked = db
    .select({ transaction: transactions, authorization: authorizations })
    .from(transactions)
    .leftJoin(authorizations, eq(authorizations.id, transactions.authorizationId))
    .where(where)
    .orderBy(...latestFirst)
    .$dynamic()
  const rows = await (span ? asked.limit(span.limit).offset(span.offset) : asked)
  if (rows.length === 0) return []
  /** Keeps what is read about Transactions to these. One parameter, however many they are. */
  const ids = rows.map(({ transaction }) => transaction.id)
  const ofThese = (column: PgColumn) => sql`${column} = ANY(${sql.param(ids)}::uuid[])`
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
  // Looked up per Transaction: not each time among those of every Authorization.
  const assignmentsOf = Map.groupBy(assigned, (assignment) => assignment.authorizationId)
  const exemptionsOf = Map.groupBy(exempt, (exemption) => exemption.authorizationId)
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
        .where(and(not(invoiceLines.released), ofThese(invoiceLines.transactionId)))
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
        .where(and(not(chargingReceiptLines.released), ofThese(chargingReceiptLines.transactionId)))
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
    .where(ofThese(dismissals.transactionId))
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
        .where(ofThese(releases.transactionId))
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
    const ofAuthorization = assignmentsOf.get(transaction.authorizationId ?? '') ?? []
    const condition = conditionOf(transaction, {
      document: line?.state ?? null,
      dismissed: dismissal !== null && dismissal.restoredAt === null,
      assignments: ofAuthorization,
      exemptions: exemptionsOf.get(transaction.authorizationId ?? '') ?? [],
      priceVersionsOf: tariffs.priceVersionsOf,
      valuedByCostBasis: costBases.valuedByCostBasis,
      archivedCustomer: (assignment) => assignment.customerArchivedAt !== null,
      timeZone,
    })
    const startDay = dayOf(transaction.startedAt, timeZone)
    const assignment = assignmentCovering(ofAuthorization, transaction.authorizationId, startDay)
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
