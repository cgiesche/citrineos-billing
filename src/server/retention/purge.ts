import { and, eq, inArray, isNotNull, or, sql } from 'drizzle-orm'
import type { TransactionCondition } from '../../shared/conditions.ts'
import { refuse } from '../api/trpc.ts'
import type { SessionUser } from '../auth/sessions.ts'
import { referenceValueOn } from '../billing/reference-values.ts'
import { covers, type Day, dayOf, labelOf } from '../billing/rules.ts'
import { transactionViews } from '../billing/transaction-views.ts'
import type { Database, Db } from '../db/client.ts'
import {
  assignments,
  authorizations,
  chargingReceiptLines,
  chargingReceipts,
  customers,
  deliveries,
  discrepancies,
  dismissals,
  documentStubs,
  exemptions,
  invoiceLines,
  invoices,
  releases,
  transactions,
} from '../db/schema.ts'
import { taxRules } from '../invoicing/taxation.ts'
import type { Jurisdiction } from '../jurisdiction/jurisdiction.ts'
import { retentionHorizonYears } from './horizon.ts'
import {
  pastHorizon,
  purgeableDocuments,
  purgedNoLater,
  type RetainedDocument,
  retainedUntil,
  retentionEnded,
  transactionsGoingWith,
} from './retention.ts'
import { deleteUsersWithoutActs } from './users.ts'

/**
 * The Purge list and the Purge (spec sections 12.2 to 12.4, ADR 0010). The
 * list says what has passed its Retention Period or the retention horizon;
 * nothing is removed until a User selects from it and confirms. A Purge is
 * the only thing in the system that deletes an issued document.
 */

type Instance = { jurisdiction: Jurisdiction; timeZone: string; now: () => Date }

export type DocumentKind = 'invoice' | 'cancellationInvoice' | 'chargingReceipt'

/** A Transaction on no document may be purged after the horizon in these conditions, and in no other. */
const purgeableConditions: readonly TransactionCondition[] = [
  'unassigned',
  'dismissed',
  'held',
  'exempt',
  // Needs no action and reaches no document, like a dismissed one.
  'zeroQuantity',
]

/** What a User selected from the Purge list, each by its id. */
export type PurgeSelection = {
  documents: string[]
  transactions: string[]
  assignments: string[]
  exemptions: string[]
}

/** Every document, Drafts included, with what retention needs to know of it. */
async function documentsOf(db: Db) {
  const invoiceRows = await db
    .select({
      id: invoices.id,
      state: invoices.state,
      number: invoices.number,
      issuedOn: invoices.issuedOn,
      cancels: invoices.cancelsInvoiceId,
      buyer: invoices.buyer,
      customerId: invoices.customerId,
      issuedBy: invoices.issuedBy,
    })
    .from(invoices)
  const invoiceLineRows = await db
    .select({
      documentId: invoiceLines.invoiceId,
      transactionId: invoiceLines.transactionId,
      released: invoiceLines.released,
    })
    .from(invoiceLines)
  const receiptRows = await db
    .select({
      id: chargingReceipts.id,
      state: chargingReceipts.state,
      number: chargingReceipts.number,
      issuedOn: chargingReceipts.issuedOn,
      replaces: chargingReceipts.replacesChargingReceiptId,
      recipient: chargingReceipts.recipient,
      assignmentId: chargingReceipts.assignmentId,
      customerId: assignments.customerId,
      issuedBy: chargingReceipts.issuedBy,
      withdrawnBy: chargingReceipts.withdrawnBy,
    })
    .from(chargingReceipts)
    .innerJoin(assignments, eq(assignments.id, chargingReceipts.assignmentId))
  const receiptLineRows = await db
    .select({
      documentId: chargingReceiptLines.chargingReceiptId,
      transactionId: chargingReceiptLines.transactionId,
      released: chargingReceiptLines.released,
    })
    .from(chargingReceiptLines)
  const linesOf = (lines: typeof invoiceLineRows, id: string) =>
    lines
      .filter((line) => line.documentId === id)
      .map(({ transactionId, released }) => ({ transactionId, released }))
  return [
    ...invoiceRows.map((row) => ({
      id: row.id,
      kind: (row.cancels ? 'cancellationInvoice' : 'invoice') as DocumentKind,
      issued: row.state === 'issued',
      number: row.number,
      issuedOn: row.issuedOn,
      cancels: row.cancels,
      replaces: null,
      customer: row.buyer && { number: row.buyer.customerNumber, name: row.buyer.name },
      customerId: row.customerId,
      assignmentId: null as string | null,
      actors: [row.issuedBy],
      lines: linesOf(invoiceLineRows, row.id),
    })),
    ...receiptRows.map((row) => ({
      id: row.id,
      kind: 'chargingReceipt' as DocumentKind,
      issued: row.state === 'issued',
      number: row.number,
      issuedOn: row.issuedOn,
      cancels: null,
      replaces: row.replaces,
      customer: row.recipient && { number: row.recipient.customerNumber, name: row.recipient.name },
      customerId: row.customerId,
      assignmentId: row.assignmentId as string | null,
      actors: [row.issuedBy, row.withdrawnBy],
      lines: linesOf(receiptLineRows, row.id),
    })),
  ] satisfies RetainedDocument[]
}

/**
 * Everything retention has ended for as of now: the Purge list, with what a
 * Purge needs beyond it.
 */
async function survey(db: Db, { jurisdiction, timeZone, now }: Instance) {
  const today = dayOf(now(), timeZone)
  const horizonYears = await retentionHorizonYears(db)
  const { overrides } = await taxRules(db, jurisdiction)
  // The Retention Period in force today decides, for every document of its kind.
  const yearsOf = (kind: DocumentKind) =>
    referenceValueOn(
      kind === 'chargingReceipt'
        ? jurisdiction.retentionPeriods.chargingReceipt
        : jurisdiction.retentionPeriods.invoice,
      overrides,
      today,
    )?.value

  const all = await documentsOf(db)
  const ended = all.filter(
    (document) =>
      document.issued &&
      document.issuedOn !== null &&
      retentionEnded(document.issuedOn, yearsOf(document.kind), today),
  )
  const purgeable = new Set(
    purgeableDocuments(
      ended.map((document) => document.id),
      all,
    ),
  )
  const numberOf = new Map(all.map((document) => [document.id, document.number]))
  const documents = ended
    .filter((document) => purgeable.has(document.id))
    .flatMap((document) => {
      const { number, issuedOn, customer } = document
      const years = yearsOf(document.kind)
      if (number === null || issuedOn === null || customer === null || years === undefined)
        return []
      return [
        {
          id: document.id,
          kind: document.kind,
          number,
          issuedOn,
          retainedUntil: retainedUntil(issuedOn, years),
          customerNumber: customer.number,
          customerName: customer.name,
          /** The documents that can only go before this one or with it, by number. */
          together: purgedNoLater(document.id, all).map((id) => ({
            id,
            number: numberOf.get(id) ?? '',
          })),
        },
      ]
    })
    .sort((a, b) => a.issuedOn.localeCompare(b.issuedOn) || a.number.localeCompare(b.number))

  const onDocument = new Set(
    all.flatMap((document) => document.lines.map((line) => line.transactionId)),
  )
  const views = await transactionViews(db, { timeZone, jurisdiction })
  const unattached = views
    .filter(
      (transaction) =>
        !onDocument.has(transaction.id) &&
        purgeableConditions.includes(transaction.condition) &&
        pastHorizon(dayOf(transaction.startedAt, timeZone), horizonYears, today),
    )
    .map((transaction) => ({
      id: transaction.id,
      startedAt: transaction.startedAt.toISOString(),
      stationName: transaction.stationName,
      label: transaction.authorization?.label ?? null,
      rawToken: transaction.rawToken,
      condition: transaction.condition,
    }))
    .reverse()

  // An ended Assignment or Exemption that is past the horizon, so that no sync brings it a Transaction any more.
  const startDays = views.map((transaction) => ({
    authorizationId: transaction.authorization?.id ?? null,
    day: dayOf(transaction.startedAt, timeZone),
  }))
  const unreferenced = (entry: { authorizationId: string; validFrom: Day; validTo: Day | null }) =>
    entry.validTo !== null &&
    pastHorizon(entry.validTo, horizonYears, today) &&
    !startDays.some(
      (start) => start.authorizationId === entry.authorizationId && covers(entry, start.day),
    )
  const receipted = new Set(all.map((document) => document.assignmentId))
  const assignmentRows = await db
    .select({
      id: assignments.id,
      authorizationId: assignments.authorizationId,
      validFrom: assignments.validFrom,
      validTo: assignments.validTo,
      customerName: customers.name,
      authorization: authorizations,
    })
    .from(assignments)
    .innerJoin(customers, eq(customers.id, assignments.customerId))
    .innerJoin(authorizations, eq(authorizations.id, assignments.authorizationId))
  const exemptionRows = await db
    .select({
      id: exemptions.id,
      authorizationId: exemptions.authorizationId,
      validFrom: exemptions.validFrom,
      validTo: exemptions.validTo,
      authorization: authorizations,
    })
    .from(exemptions)
    .innerJoin(authorizations, eq(authorizations.id, exemptions.authorizationId))
  const byPeriod = <E extends { validFrom: Day; id: string }>(a: E, b: E) =>
    a.validFrom.localeCompare(b.validFrom) || a.id.localeCompare(b.id)

  return {
    all,
    list: {
      documents,
      transactions: unattached,
      assignments: assignmentRows
        .filter((row) => unreferenced(row) && !receipted.has(row.id))
        .map((row) => ({
          id: row.id,
          customerName: row.customerName,
          label: labelOf(row.authorization),
          validFrom: row.validFrom,
          validTo: row.validTo,
        }))
        .sort(byPeriod),
      exemptions: exemptionRows
        .filter(unreferenced)
        .map((row) => ({
          id: row.id,
          label: labelOf(row.authorization),
          validFrom: row.validFrom,
          validTo: row.validTo,
        }))
        .sort(byPeriod),
    },
  }
}

export function purging(database: Database, instance: Instance) {
  return {
    /**
     * The Purge list: the documents whose Retention Period has ended, and the
     * Transactions on no document, the Assignments and the Exemptions that
     * are past the retention horizon and that nothing refers to any more.
     */
    async list() {
      return (await survey(database, instance)).list
    },

    /**
     * The Purge: removes what the User selected from the Purge list, in one
     * step. A document goes with its PDF, its lines and its Deliveries, and with every
     * Transaction no remaining document names; its stub stays for good and
     * names the User. An Archived Customer goes with its last document, a
     * User record with the last act that named it. Refused as a whole where
     * anything selected is not on the list, or a document was selected
     * without one that has to go before it or with it.
     */
    async purge(selection: PurgeSelection, user: SessionUser) {
      return database.transaction(async (tx) => {
        // Nothing may come to name a document while it is being removed.
        await tx.execute(
          sql`LOCK TABLE ${invoices}, ${invoiceLines}, ${chargingReceipts}, ${chargingReceiptLines} IN SHARE ROW EXCLUSIVE MODE`,
        )
        const { all, list } = await survey(tx, instance)
        const listed = (entries: readonly { id: string }[], ids: readonly string[]) => {
          const known = new Set(entries.map((entry) => entry.id))
          return ids.every((id) => known.has(id))
        }
        if (
          !listed(list.documents, selection.documents) ||
          !listed(list.transactions, selection.transactions) ||
          !listed(list.assignments, selection.assignments) ||
          !listed(list.exemptions, selection.exemptions)
        )
          return refuse('notPurgeable')
        const going = new Set(selection.documents)
        const purged = list.documents.filter((document) => going.has(document.id))
        if (purged.some((document) => document.together.some((other) => !going.has(other.id))))
          return refuse('purgeLeavesDocumentBehind')

        // The guards against deleting what is kept for good stand aside for this transaction alone.
        await tx.execute(sql`SELECT set_config('citrineos_billing.purging', 'on', true)`)

        const removed = all.filter((document) => going.has(document.id))
        const transactionIds = [
          ...new Set([...transactionsGoingWith([...going], all), ...selection.transactions]),
        ]
        const actors: (string | null)[] = removed.flatMap((document) => document.actors)
        if (transactionIds.length > 0) {
          const dismissed = await tx
            .delete(dismissals)
            .where(inArray(dismissals.transactionId, transactionIds))
            .returning({ by: dismissals.dismissedBy, restoredBy: dismissals.restoredBy })
          const released = await tx
            .delete(releases)
            .where(inArray(releases.transactionId, transactionIds))
            .returning({ by: releases.releasedBy })
          actors.push(
            ...dismissed.flatMap((row) => [row.by, row.restoredBy]),
            ...released.map((row) => row.by),
          )
        }

        if (purged.length > 0) {
          // The Deliveries of a document go with it; its Discrepancies go with its lines.
          const delivered = await tx
            .delete(deliveries)
            .where(
              or(
                inArray(deliveries.invoiceId, selection.documents),
                inArray(deliveries.chargingReceiptId, selection.documents),
              ),
            )
            .returning({ by: deliveries.attemptedBy })
          const acknowledged = await tx
            .select({ by: discrepancies.acknowledgedBy })
            .from(discrepancies)
            .leftJoin(invoiceLines, eq(invoiceLines.id, discrepancies.invoiceLineId))
            .leftJoin(
              chargingReceiptLines,
              eq(chargingReceiptLines.id, discrepancies.chargingReceiptLineId),
            )
            .where(
              or(
                inArray(invoiceLines.invoiceId, selection.documents),
                inArray(chargingReceiptLines.chargingReceiptId, selection.documents),
              ),
            )
          actors.push(...delivered.map((row) => row.by), ...acknowledged.map((row) => row.by))
          const purgedAt = instance.now()
          await tx.insert(documentStubs).values(
            purged.map((document) => ({
              id: document.id,
              number: document.number,
              kind: document.kind,
              issuedOn: document.issuedOn,
              customerNumber: document.customerNumber,
              purgedBy: user.id,
              purgedAt,
            })),
          )
          // The lines go with their document.
          await tx.delete(invoices).where(inArray(invoices.id, selection.documents))
          await tx.delete(chargingReceipts).where(inArray(chargingReceipts.id, selection.documents))
        }
        if (transactionIds.length > 0)
          await tx.delete(transactions).where(inArray(transactions.id, transactionIds))
        if (selection.assignments.length > 0)
          await tx.delete(assignments).where(inArray(assignments.id, selection.assignments))
        if (selection.exemptions.length > 0)
          await tx.delete(exemptions).where(inArray(exemptions.id, selection.exemptions))

        // An Archived Customer goes with its last document, and its Assignments with it.
        const customerIds = [...new Set(removed.map((document) => document.customerId))]
        let customersDeleted = 0
        if (customerIds.length > 0) {
          const left = await tx
            .select({ id: customers.id })
            .from(customers)
            .where(
              and(
                inArray(customers.id, customerIds),
                isNotNull(customers.archivedAt),
                sql`NOT EXISTS (SELECT FROM ${invoices} WHERE ${invoices.customerId} = ${customers.id})`,
                sql`NOT EXISTS (
                  SELECT FROM ${chargingReceipts}
                  JOIN ${assignments} ON ${assignments.id} = ${chargingReceipts.assignmentId}
                  WHERE ${assignments.customerId} = ${customers.id}
                )`,
              ),
            )
            .for('update')
          const without = left.map((customer) => customer.id)
          if (without.length > 0) {
            await tx.delete(assignments).where(inArray(assignments.customerId, without))
            await tx.delete(customers).where(inArray(customers.id, without))
          }
          customersDeleted = without.length
        }

        // A User record goes with the last act that names it. The Purge is an act of its User.
        await deleteUsersWithoutActs(
          tx,
          actors.filter((id): id is string => id !== null && id !== user.id),
        )

        return {
          documents: purged.length,
          transactions: transactionIds.length,
          assignments: selection.assignments.length,
          exemptions: selection.exemptions.length,
          customers: customersDeleted,
        }
      })
    },
  }
}
