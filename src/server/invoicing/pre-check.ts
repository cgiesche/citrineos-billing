import { eq, inArray } from 'drizzle-orm'
import { dayOf, type Period } from '../billing/rules.ts'
import { transactionViews } from '../billing/transaction-views.ts'
import type { Db } from '../db/client.ts'
import { customers, operator, stations, transactions } from '../db/schema.ts'
import type { Jurisdiction } from '../jurisdiction/jurisdiction.ts'
import type { ChargingReceipts } from '../receipts/charging-receipts.ts'
import type { Invoicing } from './invoices.ts'
import { type PreCheckItem, preCheckOf } from './run.ts'

/**
 * The pre-check of "Create Drafts for a period" (spec section 7.1): what a
 * User should fix first, as of now, and how many Drafts the period would
 * give. Nothing is stored about it.
 *
 * It holds the items whose data exists: Unassigned Transactions, Held
 * Transactions, Transactions without a Price Version or without a Cost Basis
 * value, bare token Labels, a positive total without an IBAN, Stations whose
 * Metering Statement is not "signed records" on an Invoice Draft or "not
 * stated" on a Charging Receipt Draft, and Customers who get two Drafts
 * because of a Tax Regime switch. The item on Archived Customers comes with
 * what it checks.
 */
export async function preCheck(
  db: Db,
  invoicing: Invoicing,
  chargingReceipts: ChargingReceipts,
  period: Period,
  { timeZone, jurisdiction }: { timeZone: string; jurisdiction: Jurisdiction },
): Promise<{ items: PreCheckItem[]; drafts: number }> {
  const inPeriod = (await transactionViews(db, { timeZone, jurisdiction })).filter(
    (transaction) => {
      const startDay = dayOf(transaction.startedAt, timeZone)
      return period.from <= startDay && startDay <= period.to
    },
  )
  const measured = new Map(
    (
      await db
        .select({
          transactionId: transactions.id,
          meteringStatement: stations.meteringStatement,
        })
        .from(transactions)
        .innerJoin(stations, eq(stations.citrineosId, transactions.citrineosStationId))
    ).map((row) => [row.transactionId, row.meteringStatement]),
  )
  const [master] = await db.select({ iban: operator.iban }).from(operator)

  const { switchDays, drafts: due } = await invoicing.draftsDue(period)
  // Two Drafts with different periods come of a Tax Regime switch; two of one
  // period come of the Price Kind, of which the pre-check says nothing.
  const twice = [...Map.groupBy(due, (draft) => draft.customerId)]
    .filter(([, drafts]) => new Set(drafts.map((draft) => draft.period.from)).size > 1)
    .map(([customerId]) => customerId)
  const split =
    twice.length === 0
      ? []
      : await db
          .select({ id: customers.id, name: customers.name })
          .from(customers)
          .where(inArray(customers.id, twice))
          .orderBy(customers.customerNumber)
  const existing = (await invoicing.list()).filter(
    (invoice) =>
      invoice.state === 'draft' &&
      invoice.period.from <= period.to &&
      period.from <= invoice.period.to,
  )
  const positive = (drafts: readonly { totalGrossCents: number }[]) =>
    drafts.filter((draft) => draft.totalGrossCents > 0).length

  return {
    items: preCheckOf({
      transactions: inPeriod.map((transaction) => ({
        condition: transaction.condition,
        authorization: transaction.authorization,
        receiptOnly: transaction.receiptOnly,
        customer: transaction.customer,
        station: {
          name: transaction.stationName ?? '',
          // A Station the sync never saw, or one CitrineOS has deleted, has no statement.
          meteringStatement: measured.get(transaction.id) ?? 'notStated',
        },
      })),
      ibanStored: Boolean(master?.iban),
      draftsWithPositiveTotal: positive(due) + positive(existing),
      taxRegimeSwitch: { switchDays, customers: split },
    }),
    drafts: due.length + (await chargingReceipts.draftsDue(period)).length,
  }
}
