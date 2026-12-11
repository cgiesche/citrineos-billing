import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm'
import type { Period } from '../billing/rules.ts'
import type { Database, Db } from '../db/client.ts'
import {
  chargingReceiptLines,
  chargingReceipts,
  documentStubs,
  invoiceLines,
  invoices,
  transactions,
} from '../db/schema.ts'
import {
  type ExportInvoice,
  type ExportReceipt,
  type ExportStub,
  issuedWithin,
  type Table,
  tables,
  tablesOf,
} from './tables.ts'
import { pdfFileNameOf, type ZipFile, zip } from './zip.ts'

/**
 * The Bookkeeping Export (spec section 9): one ZIP with tables of every
 * document issued in a span of days and their original PDFs, for the tax
 * advisor or a tax audit. It only reads: an export is not stored, leaves no
 * record, names no User and is not a Delivery. It holds only what issued
 * documents froze, with the payment status and the Withdrawals as of now, and
 * no internal database id. The same in every Jurisdiction.
 */

/** How many documents one query asks for the PDFs of, so no answer grows without bound. */
const PDF_BATCH = 50

const batchesOf = <T>(all: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(all.length / size) }, (_, index) =>
    all.slice(index * size, (index + 1) * size),
  )

/** A value Issue froze: absent only on a Draft, which no export reads. */
function frozen<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('an issued document lacks a value')
  return value
}

type Stored = { id: string; number: string; pdf: Buffer }

/** The file of the description: what every table and column means, in German and English. */
export function descriptionOf(span: Period, createdAt: Date): string {
  const created = `${createdAt.toISOString().slice(0, 19)}Z`
  const columnsOf = (table: Table<never>, language: 'de' | 'en') =>
    table.columns.map((column) => `  ${column.name}: ${column[language]}`)
  const section = (language: 'de' | 'en') =>
    tables.flatMap((table) => ['', table.file, table[language], ...columnsOf(table, language)])
  return [
    'DEUTSCH',
    '=======',
    '',
    `Buchhaltungsexport der Dokumente mit Ausstellungsdatum von ${span.from} bis ${span.to}.`,
    `Erstellt am ${created} (UTC).`,
    '',
    'Der Export enthält jede Rechnung, jede Stornorechnung und jeden Ladebeleg, die in der Spanne ausgestellt wurden, jeweils genau einmal: nach dem eigenen Ausstellungsdatum. Eine Rechnung und ihre Stornorechnung nennen einander über die Nummer, auch wenn eine von beiden außerhalb der Spanne liegt.',
    'Alle Angaben sind die, die bei der Ausstellung auf dem Dokument festgehalten wurden. Nur der Zahlungsstatus, die Stornierung und das Zurückziehen eines Ladebelegs geben den Stand zum Zeitpunkt des Exports wieder.',
    'Die Tabellen sind CSV-Dateien: UTF-8, durch Komma getrennt, erste Zeile mit Spaltennamen, Felder bei Bedarf in doppelten Anführungszeichen. Ein Datum steht als JJJJ-MM-TT, ein Zeitpunkt als JJJJ-MM-TTThh:mm:ssZ in UTC, eine Zahl mit Dezimalpunkt und ohne Tausendertrennzeichen. Ein leeres Feld bedeutet: keine Angabe.',
    'Die Original-PDFs liegen in den Ordnern invoices/ und charging-receipts/, benannt nach der Nummer des Dokuments. Die Spalte pdf_file nennt den Pfad.',
    'Ein Dokument, das nach Ablauf seiner Aufbewahrungsfrist gelöscht wurde, steht nur noch in purged_documents.csv, mit Nummer, Art, Ausstellungsdatum und Kundennummer.',
    ...section('de'),
    '',
    '',
    'ENGLISH',
    '=======',
    '',
    `Bookkeeping Export of the documents with a date of Issue from ${span.from} to ${span.to}.`,
    `Created at ${created} (UTC).`,
    '',
    'The export holds every Invoice, Cancellation Invoice and Charging Receipt issued in the span, each exactly once: by its own date of Issue. An Invoice and its Cancellation Invoice name each other by number, even where one of the two lies outside the span.',
    'All data is what the document froze at Issue. Only the payment status, the cancellation and the Withdrawal of a Charging Receipt show the state as of export time.',
    'The tables are CSV files: UTF-8, comma-separated, column names in the first line, fields in double quotes where needed. A date is written YYYY-MM-DD, a time YYYY-MM-DDThh:mm:ssZ in UTC, a number with a decimal point and no thousands separator. An empty field means: no value.',
    'The original PDFs are in the folders invoices/ and charging-receipts/, named by the number of the document. The column pdf_file gives the path.',
    'A document that was purged after its Retention Period ended is left in purged_documents.csv only, with its number, kind, date of Issue and Customer Number.',
    ...section('en'),
    '',
  ].join('\r\n')
}

export function bookkeepingExport(database: Database, { now }: { now: () => Date }) {
  /** The Invoices and Cancellation Invoices issued in the span, by number, and their PDFs. */
  async function invoicesIn(db: Db, span: Period, purgedNumberOf: ReadonlyMap<string, string>) {
    // Every issued one, so that two documents name each other across the edge of the span.
    const issued = (
      await db
        .select({
          id: invoices.id,
          number: invoices.number,
          issuedOn: invoices.issuedOn,
          cancelsInvoiceId: invoices.cancelsInvoiceId,
        })
        .from(invoices)
        .where(eq(invoices.state, 'issued'))
        .orderBy(asc(invoices.number))
    ).map((row) => ({ ...row, number: frozen(row.number), issuedOn: frozen(row.issuedOn) }))
    // A purged document is still named by number: its stub kept the id.
    const numberOf = new Map([
      ...purgedNumberOf,
      ...issued.map((row) => [row.id, row.number] as const),
    ])
    const cancelledBy = new Map(
      issued.flatMap((row) => (row.cancelsInvoiceId ? [[row.cancelsInvoiceId, row.number]] : [])),
    )
    const ids = issuedWithin(issued, span).map((row) => row.id)
    if (ids.length === 0) return { documents: [], pdfs: [] }

    const rows = await db
      .select({
        id: invoices.id,
        periodFrom: invoices.periodFrom,
        periodTo: invoices.periodTo,
        cancelsInvoiceId: invoices.cancelsInvoiceId,
        paidOn: invoices.paidOn,
        paymentNote: invoices.paymentNote,
        number: invoices.number,
        issuedOn: invoices.issuedOn,
        currency: invoices.currency,
        taxRegime: invoices.taxRegime,
        priceKind: invoices.priceKind,
        stations: invoices.stations,
        buyer: invoices.buyer,
        totalGrossCents: invoices.totalGrossCents,
        totalVatCents: invoices.totalVatCents,
        totalNetCents: invoices.totalNetCents,
        vatBreakdown: invoices.vatBreakdown,
      })
      .from(invoices)
      .where(inArray(invoices.id, ids))
      .orderBy(asc(invoices.number))
    const lines = await db
      .select({
        invoiceId: invoiceLines.invoiceId,
        position: invoiceLines.position,
        transactionIdentifier: transactions.citrineosTransactionId,
        startedAt: invoiceLines.startedAt,
        endedAt: invoiceLines.endedAt,
        stationName: invoiceLines.stationName,
        label: invoiceLines.label,
        meterStartWh: invoiceLines.meterStartWh,
        meterStopWh: invoiceLines.meterStopWh,
        quantity: invoiceLines.quantity,
        unitCode: invoiceLines.unitCode,
        unitPrice: invoiceLines.unitPrice,
        flatFeeCents: invoiceLines.flatFeeCents,
        vatCategory: invoiceLines.vatCategory,
        vatRateBasisPoints: invoiceLines.vatRateBasisPoints,
        amountCents: invoiceLines.amountCents,
      })
      .from(invoiceLines)
      .innerJoin(transactions, eq(transactions.id, invoiceLines.transactionId))
      .where(and(inArray(invoiceLines.invoiceId, ids), isNotNull(invoiceLines.position)))
      .orderBy(asc(invoiceLines.position))

    const documents: ExportInvoice[] = rows.map((row) => {
      const number = frozen(row.number)
      return {
        number,
        kind: row.cancelsInvoiceId ? 'cancellationInvoice' : 'invoice',
        issuedOn: frozen(row.issuedOn),
        period: { from: row.periodFrom, to: row.periodTo },
        buyer: frozen(row.buyer),
        taxRegime: frozen(row.taxRegime),
        priceKind: frozen(row.priceKind),
        currency: frozen(row.currency),
        totalNetCents: frozen(row.totalNetCents),
        totalVatCents: frozen(row.totalVatCents),
        totalGrossCents: frozen(row.totalGrossCents),
        vatBreakdown: frozen(row.vatBreakdown),
        cancelsNumber: row.cancelsInvoiceId ? frozen(numberOf.get(row.cancelsInvoiceId)) : null,
        cancelledByNumber: cancelledBy.get(row.id) ?? null,
        paidOn: row.paidOn,
        paymentNote: row.paymentNote,
        locations: new Map(
          (row.stations ?? []).flatMap((station) =>
            station.location ? [[station.name, station.location]] : [],
          ),
        ),
        lines: lines
          .filter((line) => line.invoiceId === row.id)
          .map((line) => ({
            position: frozen(line.position),
            transactionIdentifier: line.transactionIdentifier,
            startedAt: frozen(line.startedAt),
            endedAt: line.endedAt,
            stationName: frozen(line.stationName),
            label: frozen(line.label),
            meterStartWh: line.meterStartWh,
            meterStopWh: line.meterStopWh,
            quantity: frozen(line.quantity),
            unitCode: frozen(line.unitCode),
            unitPrice: frozen(line.unitPrice),
            flatFeeCents: frozen(line.flatFeeCents),
            vatCategory: line.vatCategory,
            vatRateBasisPoints: line.vatRateBasisPoints,
            amountCents: frozen(line.amountCents),
          })),
        pdfFile: `invoices/${pdfFileNameOf(number)}`,
      }
    })

    const pdfs: Stored[] = []
    for (const batch of batchesOf(ids, PDF_BATCH)) {
      const stored = await db
        .select({ id: invoices.id, number: invoices.number, pdf: invoices.pdf })
        .from(invoices)
        .where(inArray(invoices.id, batch))
      pdfs.push(
        ...stored.map((row) => ({ id: row.id, number: frozen(row.number), pdf: frozen(row.pdf) })),
      )
    }
    return { documents, pdfs }
  }

  /** The Charging Receipts issued in the span, withdrawn ones included, by number, and their PDFs. */
  async function receiptsIn(db: Db, span: Period, purgedNumberOf: ReadonlyMap<string, string>) {
    const issued = (
      await db
        .select({
          id: chargingReceipts.id,
          number: chargingReceipts.number,
          issuedOn: chargingReceipts.issuedOn,
          replacesChargingReceiptId: chargingReceipts.replacesChargingReceiptId,
        })
        .from(chargingReceipts)
        .where(eq(chargingReceipts.state, 'issued'))
        .orderBy(asc(chargingReceipts.number))
    ).map((row) => ({ ...row, number: frozen(row.number), issuedOn: frozen(row.issuedOn) }))
    // A purged document is still named by number: its stub kept the id.
    const numberOf = new Map([
      ...purgedNumberOf,
      ...issued.map((row) => [row.id, row.number] as const),
    ])
    const replacedBy = new Map(
      issued.flatMap((row) =>
        row.replacesChargingReceiptId ? [[row.replacesChargingReceiptId, row.number]] : [],
      ),
    )
    const ids = issuedWithin(issued, span).map((row) => row.id)
    if (ids.length === 0) return { documents: [], pdfs: [] }

    const rows = await db
      .select({
        id: chargingReceipts.id,
        periodFrom: chargingReceipts.periodFrom,
        periodTo: chargingReceipts.periodTo,
        number: chargingReceipts.number,
        issuedOn: chargingReceipts.issuedOn,
        currency: chargingReceipts.currency,
        recipient: chargingReceipts.recipient,
        vehicleReference: chargingReceipts.vehicleReference,
        employerName: chargingReceipts.employerName,
        employerAddress: chargingReceipts.employerAddress,
        costBasis: chargingReceipts.costBasis,
        totalCents: chargingReceipts.totalCents,
        replacesChargingReceiptId: chargingReceipts.replacesChargingReceiptId,
        withdrawnAt: chargingReceipts.withdrawnAt,
      })
      .from(chargingReceipts)
      .where(inArray(chargingReceipts.id, ids))
      .orderBy(asc(chargingReceipts.number))
    const lines = await db
      .select({
        chargingReceiptId: chargingReceiptLines.chargingReceiptId,
        position: chargingReceiptLines.position,
        transactionIdentifier: transactions.citrineosTransactionId,
        startedAt: chargingReceiptLines.startedAt,
        endedAt: chargingReceiptLines.endedAt,
        stationName: chargingReceiptLines.stationName,
        label: chargingReceiptLines.label,
        meterStartWh: chargingReceiptLines.meterStartWh,
        meterStopWh: chargingReceiptLines.meterStopWh,
        quantity: chargingReceiptLines.quantity,
        unitCode: chargingReceiptLines.unitCode,
        unitPrice: chargingReceiptLines.unitPrice,
        amountCents: chargingReceiptLines.amountCents,
      })
      .from(chargingReceiptLines)
      .innerJoin(transactions, eq(transactions.id, chargingReceiptLines.transactionId))
      .where(
        and(
          inArray(chargingReceiptLines.chargingReceiptId, ids),
          isNotNull(chargingReceiptLines.position),
        ),
      )
      .orderBy(asc(chargingReceiptLines.position))

    const documents: ExportReceipt[] = rows.map((row) => {
      const number = frozen(row.number)
      return {
        number,
        issuedOn: frozen(row.issuedOn),
        period: { from: row.periodFrom, to: row.periodTo },
        recipient: frozen(row.recipient),
        vehicleReference: frozen(row.vehicleReference),
        employerName: frozen(row.employerName),
        employerAddress: frozen(row.employerAddress),
        costBasisMethod: frozen(row.costBasis).method,
        currency: frozen(row.currency),
        totalCents: row.totalCents,
        withdrawnAt: row.withdrawnAt,
        replacesNumber: row.replacesChargingReceiptId
          ? frozen(numberOf.get(row.replacesChargingReceiptId))
          : null,
        replacedByNumber: replacedBy.get(row.id) ?? null,
        lines: lines
          .filter((line) => line.chargingReceiptId === row.id)
          .map((line) => ({
            position: frozen(line.position),
            transactionIdentifier: line.transactionIdentifier,
            startedAt: frozen(line.startedAt),
            endedAt: line.endedAt,
            stationName: frozen(line.stationName),
            label: frozen(line.label),
            meterStartWh: line.meterStartWh,
            meterStopWh: line.meterStopWh,
            quantity: frozen(line.quantity),
            unitCode: frozen(line.unitCode),
            unitPrice: line.unitPrice,
            amountCents: line.amountCents,
          })),
        pdfFile: `charging-receipts/${pdfFileNameOf(number)}`,
      }
    })

    const pdfs: Stored[] = []
    for (const batch of batchesOf(ids, PDF_BATCH)) {
      const stored = await db
        .select({
          id: chargingReceipts.id,
          number: chargingReceipts.number,
          pdf: chargingReceipts.pdf,
        })
        .from(chargingReceipts)
        .where(inArray(chargingReceipts.id, batch))
      pdfs.push(
        ...stored.map((row) => ({ id: row.id, number: frozen(row.number), pdf: frozen(row.pdf) })),
      )
    }
    return { documents, pdfs }
  }

  return {
    /** The export over the documents issued in the span, as the bytes of one ZIP. */
    async create(span: Period): Promise<{ fileName: string; zip: Buffer }> {
      const createdAt = now()
      // One reading of the database: every table and PDF shows the same moment.
      const [invoiceDocuments, receiptDocuments, purged] = await database.transaction(
        async (tx) => {
          const stubs = await tx.select().from(documentStubs).orderBy(asc(documentStubs.number))
          const purgedNumberOf = new Map(stubs.map((stub) => [stub.id, stub.number]))
          const purgedInSpan: ExportStub[] = issuedWithin(stubs, span).map((stub) => ({
            number: stub.number,
            kind: stub.kind,
            issuedOn: stub.issuedOn,
            customerNumber: stub.customerNumber,
          }))
          return [
            await invoicesIn(tx, span, purgedNumberOf),
            await receiptsIn(tx, span, purgedNumberOf),
            purgedInSpan,
          ] as const
        },
        { isolationLevel: 'repeatable read', accessMode: 'read only' },
      )
      const pdfFileOf = new Map(
        [...invoiceDocuments.documents, ...receiptDocuments.documents].map((document) => [
          document.number,
          document.pdfFile,
        ]),
      )
      const byNumber = (a: Stored, b: Stored) => (a.number < b.number ? -1 : 1)
      const files: ZipFile[] = [
        { name: 'description.txt', content: Buffer.from(descriptionOf(span, createdAt), 'utf8') },
        ...tablesOf(invoiceDocuments.documents, receiptDocuments.documents, purged).map(
          (table) => ({
            name: table.file,
            content: Buffer.from(table.content, 'utf8'),
          }),
        ),
        ...[...invoiceDocuments.pdfs.sort(byNumber), ...receiptDocuments.pdfs.sort(byNumber)].map(
          (stored) => ({ name: frozen(pdfFileOf.get(stored.number)), content: stored.pdf }),
        ),
      ]
      return {
        fileName: `bookkeeping-export_${span.from}_${span.to}.zip`,
        zip: zip(files, createdAt),
      }
    },
  }
}

export type BookkeepingExport = ReturnType<typeof bookkeepingExport>
