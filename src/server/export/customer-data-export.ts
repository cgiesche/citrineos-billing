import { asc, eq, inArray, sql } from 'drizzle-orm'
import { labelOf } from '../billing/rules.ts'
import { transactionViews } from '../billing/transaction-views.ts'
import type { Database, Db } from '../db/client.ts'
import {
  assignments,
  authorizations,
  chargingReceiptLines,
  chargingReceipts,
  costBasisChanges,
  customers,
  deliveries,
  householdPrices,
  invoiceLines,
  invoices,
  tariffs,
  transactions,
} from '../db/schema.ts'
import type { Jurisdiction } from '../jurisdiction/jurisdiction.ts'
import { purgedNumbers } from '../retention/stubs.ts'
import { pdfFileNameOf, type ZipFile, zip } from './zip.ts'

/**
 * The per-Customer data export (spec section 10): one ZIP with everything the
 * system holds about one Customer, to answer that Customer's request for its
 * data. A JSON file holds the master data with the Customer Number, the
 * Assignments, the Transactions, the documents and their Deliveries; beside it
 * lie the original PDFs of every document issued to the Customer, cancelled
 * and withdrawn ones included.
 *
 * It only reads: an export is not stored, leaves no record and is not a
 * Delivery. It is not the Bookkeeping Export and shares nothing with it but
 * the ZIP writer. It works the same for an Archived Customer.
 *
 * It names no User, since who acted for the Operator is not data of the
 * Customer, and it holds no internal database id.
 */

/** The name of the JSON file in the ZIP. */
export const CUSTOMER_DATA_FILE = 'customer-data.json'

/** How many documents one query asks for the PDFs of, so no answer grows without bound. */
const PDF_BATCH = 50
/** How many documents one query asks for the Deliveries of. */
const DELIVERY_BATCH = 500

const batchesOf = <T>(all: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, index) =>
    all.slice(index * size, (index + 1) * size),
  )

type Options = { now: () => Date; timeZone: string; jurisdiction: Jurisdiction }

/** A document as a Delivery names it. */
type DeliveredDocument = {
  number: string | null
  type: 'invoice' | 'cancellationInvoice' | 'chargingReceipt'
}

export function customerDataExport(database: Database, { now, timeZone, jurisdiction }: Options) {
  async function assignmentsOf(db: Db, customerId: string) {
    const rows = await db
      .select({ assignment: assignments, authorization: authorizations, tariffName: tariffs.name })
      .from(assignments)
      .innerJoin(authorizations, eq(authorizations.id, assignments.authorizationId))
      .leftJoin(tariffs, eq(tariffs.id, assignments.tariffId))
      .where(eq(assignments.customerId, customerId))
      .orderBy(asc(assignments.validFrom), asc(authorizations.citrineosId))
    const ids = rows.map((row) => row.assignment.id)
    const changes = ids.length
      ? await db
          .select()
          .from(costBasisChanges)
          .where(inArray(costBasisChanges.assignmentId, ids))
          .orderBy(asc(costBasisChanges.validFrom))
      : []
    const prices = ids.length
      ? await db
          .select()
          .from(householdPrices)
          .where(inArray(householdPrices.assignmentId, ids))
          .orderBy(asc(householdPrices.validFrom))
      : []
    return rows.map(({ assignment, authorization, tariffName }) => ({
      authorization: {
        label: labelOf(authorization),
        tokenValue: authorization.tokenValue,
        tokenType: authorization.tokenType,
      },
      billingMode: assignment.billingMode,
      validFrom: assignment.validFrom,
      validTo: assignment.validTo,
      /** The Tariff it names; without one the default Tariff applies. */
      tariff: tariffName,
      costBasisMethod: assignment.costBasisMethod,
      costBasisChanges: changes
        .filter((change) => change.assignmentId === assignment.id)
        .map(({ validFrom, method }) => ({ validFrom, method })),
      /** Per kWh, in ten-thousandths of the currency unit. */
      householdPrices: prices
        .filter((price) => price.assignmentId === assignment.id)
        .map(({ validFrom, price }) => ({ validFrom, priceE4: price })),
      vehicleReference: assignment.vehicleReference,
      employerName: assignment.employerName,
      employerAddress: assignment.employerAddress,
    }))
  }

  /** The Transactions attributed to the Customer, the earliest first. */
  async function transactionsOf(db: Db, customerId: string) {
    const views = await transactionViews(db, { timeZone, jurisdiction })
    return views
      .filter((view) => view.customer?.id === customerId)
      .reverse()
      .map((view) => ({
        transactionIdentifier: view.citrineosTransactionId,
        startedAt: view.startedAt,
        endedAt: view.endedAt,
        stationName: view.stationName,
        authorization: view.authorization && {
          label: view.authorization.label,
          tokenValue: view.authorization.tokenValue,
        },
        rawToken: view.rawToken,
        meterStartWh: view.meterStartWh,
        meterStopWh: view.meterStopWh,
        /** The billed quantity; absent while the readings do not give one. */
        quantityWh: view.quantityWh ?? null,
        condition: view.condition,
        dismissal: view.dismissal && {
          reason: view.dismissal.reason,
          dismissedAt: view.dismissal.dismissedAt,
          restoredAt: view.dismissal.restoredAt,
        },
      }))
  }

  /** The Invoices and Cancellation Invoices of the Customer, Drafts last, and the PDFs of the issued ones. */
  async function invoicesOf(db: Db, customerId: string) {
    const rows = await db
      .select({
        id: invoices.id,
        state: invoices.state,
        number: invoices.number,
        periodFrom: invoices.periodFrom,
        periodTo: invoices.periodTo,
        issuedOn: invoices.issuedOn,
        language: invoices.language,
        currency: invoices.currency,
        taxRegime: invoices.taxRegime,
        priceKind: invoices.priceKind,
        buyer: invoices.buyer,
        totalNetCents: invoices.totalNetCents,
        totalVatCents: invoices.totalVatCents,
        totalGrossCents: invoices.totalGrossCents,
        dueOn: invoices.dueOn,
        paidOn: invoices.paidOn,
        paymentNote: invoices.paymentNote,
        cancelsInvoiceId: invoices.cancelsInvoiceId,
        cancellationReason: invoices.cancellationReason,
      })
      .from(invoices)
      .where(eq(invoices.customerId, customerId))
      .orderBy(sql`${invoices.number} asc nulls last`, asc(invoices.createdAt))
    const ids = rows.map((row) => row.id)
    const lines = ids.length
      ? await db
          .select({
            invoiceId: invoiceLines.invoiceId,
            transactionIdentifier: transactions.citrineosTransactionId,
          })
          .from(invoiceLines)
          .innerJoin(transactions, eq(transactions.id, invoiceLines.transactionId))
          .where(inArray(invoiceLines.invoiceId, ids))
          .orderBy(
            sql`${invoiceLines.position} asc nulls last`,
            asc(transactions.startedAt),
            asc(transactions.citrineosId),
          )
      : []
    // A Cancellation Invoice goes to the Customer of the Invoice it cancels: both are
    // among the rows, unless a Purge took the Invoice, whose stub kept its number.
    const numberOf = new Map<string, string | null>([
      ...(await purgedNumbers(
        db,
        rows.flatMap((row) => (row.cancelsInvoiceId ? [row.cancelsInvoiceId] : [])),
      )),
      ...rows.map((row) => [row.id, row.number] as const),
    ])
    const cancelledBy = new Map(
      rows.flatMap((row) => (row.cancelsInvoiceId ? [[row.cancelsInvoiceId, row.number]] : [])),
    )
    const documents = rows.map(({ id, cancelsInvoiceId, periodFrom, periodTo, ...row }) => ({
      id,
      number: row.number,
      kind: cancelsInvoiceId ? ('cancellationInvoice' as const) : ('invoice' as const),
      state: row.state,
      billingPeriod: { from: periodFrom, to: periodTo },
      issuedOn: row.issuedOn,
      language: row.language,
      currency: row.currency,
      taxRegime: row.taxRegime,
      priceKind: row.priceKind,
      /** The Customer as the document froze it at Issue. */
      buyer: row.buyer,
      totalNetCents: row.totalNetCents,
      totalVatCents: row.totalVatCents,
      totalGrossCents: row.totalGrossCents,
      dueOn: row.dueOn,
      paidOn: row.paidOn,
      paymentNote: row.paymentNote,
      cancelsNumber: cancelsInvoiceId ? (numberOf.get(cancelsInvoiceId) ?? null) : null,
      cancellationReason: row.cancellationReason,
      cancelledByNumber: cancelledBy.get(id) ?? null,
      pdfFile: row.number === null ? null : `invoices/${pdfFileNameOf(row.number)}`,
      transactionIdentifiers: lines
        .filter((line) => line.invoiceId === id)
        .map((line) => line.transactionIdentifier),
    }))

    const pdfs = new Map<string, Buffer>()
    const issued = documents.filter((document) => document.state === 'issued')
    for (const batch of batchesOf(issued, PDF_BATCH)) {
      const stored = await db
        .select({ id: invoices.id, pdf: invoices.pdf })
        .from(invoices)
        .where(
          inArray(
            invoices.id,
            batch.map((document) => document.id),
          ),
        )
      for (const { id, pdf } of stored) if (pdf) pdfs.set(id, pdf)
    }
    return { documents, pdfs }
  }

  /** The Charging Receipts of the Customer, Drafts last, and the PDFs of the issued ones. */
  async function receiptsOf(db: Db, customerId: string) {
    const rows = await db
      .select({
        id: chargingReceipts.id,
        state: chargingReceipts.state,
        number: chargingReceipts.number,
        periodFrom: chargingReceipts.periodFrom,
        periodTo: chargingReceipts.periodTo,
        issuedOn: chargingReceipts.issuedOn,
        language: chargingReceipts.language,
        currency: chargingReceipts.currency,
        recipient: chargingReceipts.recipient,
        vehicleReference: chargingReceipts.vehicleReference,
        employerName: chargingReceipts.employerName,
        employerAddress: chargingReceipts.employerAddress,
        costBasis: chargingReceipts.costBasis,
        totalCents: chargingReceipts.totalCents,
        replacesChargingReceiptId: chargingReceipts.replacesChargingReceiptId,
        withdrawnAt: chargingReceipts.withdrawnAt,
        withdrawalReason: chargingReceipts.withdrawalReason,
      })
      .from(chargingReceipts)
      .innerJoin(assignments, eq(assignments.id, chargingReceipts.assignmentId))
      .where(eq(assignments.customerId, customerId))
      .orderBy(sql`${chargingReceipts.number} asc nulls last`, asc(chargingReceipts.createdAt))
    const ids = rows.map((row) => row.id)
    const lines = ids.length
      ? await db
          .select({
            chargingReceiptId: chargingReceiptLines.chargingReceiptId,
            transactionIdentifier: transactions.citrineosTransactionId,
          })
          .from(chargingReceiptLines)
          .innerJoin(transactions, eq(transactions.id, chargingReceiptLines.transactionId))
          .where(inArray(chargingReceiptLines.chargingReceiptId, ids))
          .orderBy(
            sql`${chargingReceiptLines.position} asc nulls last`,
            asc(transactions.startedAt),
            asc(transactions.citrineosId),
          )
      : []
    // A replacement covers the Assignment of the Charging Receipt it replaces: both are
    // among the rows, unless a Purge took the replaced one, whose stub kept its number.
    const numberOf = new Map<string, string | null>([
      ...(await purgedNumbers(
        db,
        rows.flatMap((row) =>
          row.replacesChargingReceiptId ? [row.replacesChargingReceiptId] : [],
        ),
      )),
      ...rows.map((row) => [row.id, row.number] as const),
    ])
    const replacedBy = new Map(
      rows.flatMap((row) =>
        row.replacesChargingReceiptId ? [[row.replacesChargingReceiptId, row.number]] : [],
      ),
    )
    const documents = rows.map(
      ({ id, replacesChargingReceiptId, periodFrom, periodTo, costBasis, ...row }) => ({
        id,
        number: row.number,
        state: row.state,
        receiptPeriod: { from: periodFrom, to: periodTo },
        issuedOn: row.issuedOn,
        language: row.language,
        currency: row.currency,
        /** The Customer as the document froze it at Issue. */
        recipient: row.recipient,
        vehicleReference: row.vehicleReference,
        employerName: row.employerName,
        employerAddress: row.employerAddress,
        costBasisMethod: costBasis?.method ?? null,
        totalCents: row.totalCents,
        withdrawnAt: row.withdrawnAt,
        withdrawalReason: row.withdrawalReason,
        replacesNumber: replacesChargingReceiptId
          ? (numberOf.get(replacesChargingReceiptId) ?? null)
          : null,
        replacedByNumber: replacedBy.get(id) ?? null,
        pdfFile: row.number === null ? null : `charging-receipts/${pdfFileNameOf(row.number)}`,
        transactionIdentifiers: lines
          .filter((line) => line.chargingReceiptId === id)
          .map((line) => line.transactionIdentifier),
      }),
    )

    const pdfs = new Map<string, Buffer>()
    const issued = documents.filter((document) => document.state === 'issued')
    for (const batch of batchesOf(issued, PDF_BATCH)) {
      const stored = await db
        .select({ id: chargingReceipts.id, pdf: chargingReceipts.pdf })
        .from(chargingReceipts)
        .where(
          inArray(
            chargingReceipts.id,
            batch.map((document) => document.id),
          ),
        )
      for (const { id, pdf } of stored) if (pdf) pdfs.set(id, pdf)
    }
    return { documents, pdfs }
  }

  /** The Deliveries of the documents, in the order they were recorded. */
  async function deliveriesOf(db: Db, documents: Map<string, DeliveredDocument>) {
    const rows: (typeof deliveries.$inferSelect)[] = []
    for (const batch of batchesOf([...documents.keys()], DELIVERY_BATCH)) {
      rows.push(
        ...(await db.select().from(deliveries).where(inArray(deliveries.invoiceId, batch))),
        ...(await db.select().from(deliveries).where(inArray(deliveries.chargingReceiptId, batch))),
      )
    }
    return rows
      .sort((a, b) => a.sequence - b.sequence)
      .map((row) => {
        const document = documents.get(row.invoiceId ?? row.chargingReceiptId ?? '')
        return {
          documentNumber: document?.number ?? null,
          documentType: document?.type ?? null,
          channel: row.channel,
          attemptedAt: row.attemptedAt,
          recipients: row.recipients,
          bcc: row.bcc,
          outcome: row.outcome,
          serverResponse: row.serverResponse,
          messageId: row.messageId,
        }
      })
  }

  return {
    /** The export of one Customer as the bytes of one ZIP; nothing where there is no such Customer. */
    async create(customerId: string): Promise<{ fileName: string; zip: Buffer } | undefined> {
      const exportedAt = now()
      // One reading of the database: the JSON and the PDFs show the same moment.
      const read = await database.transaction(
        async (tx) => {
          const [customer] = await tx.select().from(customers).where(eq(customers.id, customerId))
          if (!customer) return undefined
          const invoiced = await invoicesOf(tx, customerId)
          const receipted = await receiptsOf(tx, customerId)
          const documents = new Map<string, DeliveredDocument>([
            ...invoiced.documents.map(
              ({ id, number, kind }) => [id, { number, type: kind }] as const,
            ),
            ...receipted.documents.map(
              ({ id, number }) => [id, { number, type: 'chargingReceipt' }] as const,
            ),
          ])
          return {
            customer,
            assignments: await assignmentsOf(tx, customerId),
            transactions: await transactionsOf(tx, customerId),
            invoiced,
            receipted,
            deliveries: await deliveriesOf(tx, documents),
          }
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      )
      if (!read) return undefined

      const { id: _customerId, ...masterData } = read.customer
      const withoutId = <T extends { id: string }>({ id: _id, ...document }: T) => document
      const data = {
        exportedAt,
        customer: masterData,
        assignments: read.assignments,
        transactions: read.transactions,
        invoices: read.invoiced.documents.map(withoutId),
        chargingReceipts: read.receipted.documents.map(withoutId),
        deliveries: read.deliveries,
      }
      const pdfsOf = ({
        documents,
        pdfs,
      }: {
        documents: { id: string; pdfFile: string | null }[]
        pdfs: Map<string, Buffer>
      }): ZipFile[] =>
        documents.flatMap(({ id, pdfFile }) => {
          const pdf = pdfs.get(id)
          return pdf && pdfFile ? [{ name: pdfFile, content: pdf }] : []
        })
      const files: ZipFile[] = [
        { name: CUSTOMER_DATA_FILE, content: Buffer.from(JSON.stringify(data, null, 2), 'utf8') },
        ...pdfsOf(read.invoiced),
        ...pdfsOf(read.receipted),
      ]
      return {
        fileName: `customer-data_${read.customer.customerNumber}.zip`,
        zip: zip(files, exportedAt),
      }
    },
  }
}

export type CustomerDataExport = ReturnType<typeof customerDataExport>
