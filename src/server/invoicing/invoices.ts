import { createHash } from 'node:crypto'
import {
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  isNull,
  lt,
  notExists,
  sql,
} from 'drizzle-orm'
import type { MeteringStatement } from '../../shared/metering-statement.ts'
import { refuse } from '../api/trpc.ts'
import type { SessionUser } from '../auth/sessions.ts'
import {
  assignmentCovering,
  type Day,
  dayOf,
  formatKwh,
  formatUnitPrice,
  labelOf,
  type Period,
  transactionsForDraft,
} from '../billing/rules.ts'
import { lineTaxOn, missingInvoiceFields, taxRegimeOn } from '../billing/tax.ts'
import type { Database, Db } from '../db/client.ts'
import {
  assignments,
  authorizations,
  customers,
  dismissals,
  exemptions,
  type FrozenBuyer,
  type FrozenSeller,
  type FrozenStation,
  invoiceLines,
  invoices,
  logos,
  type OverrideUse,
  operator,
  priceVersions,
  stations,
  transactions,
  users,
} from '../db/schema.ts'
import {
  type InvoiceDocument,
  invoiceLegal,
  type Logo,
  renderInvoicePdf,
} from '../documents/invoice-pdf.ts'
import { DOCUMENT_LANGUAGE } from '../documents/invoice-texts.ts'
import type { InvoiceField, Jurisdiction, TaxRegime } from '../jurisdiction/jurisdiction.ts'
import { assignNumber } from './number-ranges.ts'
import { dueDate, epcQrPayload } from './payment.ts'
import { type InvoiceTotals, invoiceTotals, type PricedLine, priceLines } from './pricing.ts'
import { tariffResolution } from './tariffs.ts'
import { taxRules } from './taxation.ts'

/**
 * Invoices from Draft to Issue (spec sections 5.1 to 5.3). A Draft names its
 * Transactions and nothing else: lines and totals are calculated whenever it
 * is shown. Issue freezes them, with the Customer and the Operator, and
 * stores the PDF.
 */

/** The instance: its clock, its time zone and its Jurisdiction. */
type Clock = { timeZone: string; now: () => Date; jurisdiction: Jurisdiction }

/**
 * Why a Draft cannot be issued: master data the Tax Regime makes mandatory
 * is missing, there is no payment term, a line has no amount, a Reference
 * Value the Draft needs has neither a shipped value nor an Override for the
 * period, or its Transactions fall under two Tax Regimes (spec sections 5.2,
 * 5.4).
 */
export type IssueBlocker =
  | InvoiceField
  | 'paymentTerm'
  | 'lineWithoutAmount'
  | 'referenceValueMissing'
  | 'twoTaxRegimes'

/** A Reference Value a Draft needs and does not find: which one, and for which day. */
export type MissingReferenceValue = { series: string; name: TaxRegime['name']; day: Day }

export type InvoiceLineView = {
  transactionId: string
  startedAt: string
  endedAt: string | null
  stationName: string
  label: string
  meterStartWh: number | null
  meterStopWh: number | null
  /** kWh with 3 decimals; absent when the line has no amount. */
  quantity: string | null
  /** Per kWh, with 4 decimals. */
  unitPrice: string | null
  /** The flat fee of the Transaction; 0 where its Price Version has none. */
  flatFeeCents: number | null
  amountCents: number | null
}

export type InvoiceView = {
  id: string
  state: 'draft' | 'issued'
  number: string | null
  period: Period
  issuedOn: Day | null
  issuedAt: string | null
  /** The name of the User who issued it. */
  issuedBy: string | null
  pdfSha256: string | null
  customerId: string
  /**
   * The payment term in whole days: as of now on a Draft, as frozen on an
   * issued Invoice. Absent where the Operator has set none.
   */
  paymentTermDays: number | null
  /** The due date of an issued Invoice: its date plus the payment term. */
  dueOn: Day | null
  /** The Customer: as of now on a Draft, as frozen on an issued Invoice. */
  customer: FrozenBuyer
  /** The Operator: as of now on a Draft, as frozen on an issued Invoice. */
  operator: FrozenSeller
  lines: InvoiceLineView[]
  totals: InvoiceTotals
  /**
   * The Tax Regime: of the day its Transactions ended on a Draft, as frozen on
   * an issued Invoice. Without VAT the totals are one sum.
   */
  taxRegime: { code: string; name: TaxRegime['name']; chargesVat: boolean }
  issueBlockedBy: IssueBlocker[]
  /** With the blocker `referenceValueMissing`: what is missing. */
  missingReferenceValues: MissingReferenceValue[]
}

/** The unit of every quantity: kWh, by UN/ECE Recommendation 20. */
const UNIT_CODE = 'KWH'

/**
 * The Operator's master data as a document issued now would freeze it: the
 * seller, the logo and the payment term.
 */
async function currentOperator(db: Db) {
  const [found] = await db
    .select({ row: operator, logo: logos })
    .from(operator)
    .leftJoin(logos, eq(logos.id, operator.logoId))
  const row = found?.row
  const name = row?.companyName ?? ''
  const seller: FrozenSeller = {
    name,
    nameLine2: row?.nameLine2 ?? '',
    street: row?.street ?? '',
    postalCode: row?.postalCode ?? '',
    city: row?.city ?? '',
    country: row?.country ?? '',
    taxIdentifiers: row?.taxIdentifiers ?? [],
    email: row?.email ?? '',
    phone: row?.phone ?? '',
    website: row?.website ?? '',
    bank: row?.iban
      ? {
          // The account holder is the company unless the Operator names another.
          accountHolder: row.accountHolder || name,
          iban: row.iban,
          bic: row.bic,
          bankName: row.bankName,
        }
      : null,
    footerText: row?.footerTexts[DOCUMENT_LANGUAGE] ?? '',
  }
  const logo: (Logo & { id: string }) | null = found?.logo ?? null
  return { seller, logo, paymentTermDays: row ? row.paymentTermDays : null }
}

const buyerOf = (customer: typeof customers.$inferSelect): FrozenBuyer => ({
  customerNumber: customer.customerNumber,
  kind: customer.kind,
  name: customer.name,
  street: customer.street,
  postalCode: customer.postalCode,
  city: customer.city,
  country: customer.country,
  customerReference: customer.customerReference,
})

/**
 * The Stations of the lines in the order of the lines, each once with its
 * meter serial number and Location as the Transaction copies hold them, and
 * with its Metering Statement as it is now.
 */
function stationsOf(
  lines: readonly {
    stationName: string
    meterSerialNumber: string | null
    meteringStatement: MeteringStatement
    locationName: string | null
    locationStreet: string | null
    locationPostalCode: string | null
    locationCity: string | null
    locationCountry: string | null
  }[],
): FrozenStation[] {
  const named = new Map<string, FrozenStation>()
  for (const line of lines) {
    const parts = [
      line.locationName,
      line.locationStreet,
      line.locationPostalCode,
      line.locationCity,
      line.locationCountry,
    ]
    const station: FrozenStation = {
      name: line.stationName,
      meterSerialNumber: line.meterSerialNumber,
      meteringStatement: line.meteringStatement,
      location: parts.every((part) => part === null)
        ? null
        : {
            name: line.locationName ?? '',
            street: line.locationStreet ?? '',
            postalCode: line.locationPostalCode ?? '',
            city: line.locationCity ?? '',
            country: line.locationCountry ?? '',
          },
    }
    // A Station whose Location or meter serial number changed between two of its
    // Transactions is named with both.
    const key = JSON.stringify(station)
    if (!named.has(key)) named.set(key, station)
  }
  return [...named.values()]
}

type InvoiceRow = Omit<typeof invoices.$inferSelect, 'pdf'>

/** A Draft as it stands now: priced lines, totals, parties and what blocks Issue. */
async function draftContent(db: Db, invoice: InvoiceRow, clock: Clock) {
  const [customer] = await db.select().from(customers).where(eq(customers.id, invoice.customerId))
  if (!customer) throw new Error(`Invoice ${invoice.id} has no Customer`)
  const sources = await db
    .select({
      lineId: invoiceLines.id,
      transactionId: transactions.id,
      authorizationId: transactions.authorizationId,
      startedAt: transactions.startedAt,
      endedAt: transactions.endedAt,
      stationName: transactions.stationName,
      meterSerialNumber: transactions.meterSerialNumber,
      meteringStatement: stations.meteringStatement,
      locationName: transactions.locationName,
      locationStreet: transactions.locationStreet,
      locationPostalCode: transactions.locationPostalCode,
      locationCity: transactions.locationCity,
      locationCountry: transactions.locationCountry,
      meterStartWh: transactions.meterStartWh,
      meterStopWh: transactions.meterStopWh,
      citrineosTotalKwh: transactions.citrineosTotalKwh,
      rawToken: transactions.rawToken,
      operatorLabel: authorizations.operatorLabel,
      citrineosName: authorizations.citrineosName,
      tokenValue: authorizations.tokenValue,
    })
    .from(invoiceLines)
    .innerJoin(transactions, eq(transactions.id, invoiceLines.transactionId))
    .leftJoin(authorizations, eq(authorizations.id, transactions.authorizationId))
    .leftJoin(stations, eq(stations.citrineosId, transactions.citrineosStationId))
    .where(eq(invoiceLines.invoiceId, invoice.id))
  const ofCustomer = await db
    .select()
    .from(assignments)
    .where(eq(assignments.customerId, invoice.customerId))
  const tariffs = await tariffResolution(db)
  const { jurisdiction } = clock
  const tax = await taxRules(db, jurisdiction)

  const lines = priceLines(
    sources.map(
      ({
        operatorLabel,
        citrineosName,
        tokenValue,
        rawToken,
        stationName,
        meteringStatement,
        ...source
      }) => ({
        ...source,
        stationName: stationName ?? '',
        // A Station the sync never saw, or one CitrineOS has deleted, has no statement.
        meteringStatement: meteringStatement ?? ('notStated' as const),
        label:
          tokenValue === null
            ? (rawToken ?? '')
            : labelOf({ operatorLabel, citrineosName, tokenValue }),
      }),
    ),
    {
      // The Tariff of the Assignment that covers the start day, as it is now.
      priceVersionsOf: (source) =>
        tariffs.priceVersionsOf(
          assignmentCovering(
            ofCustomer,
            source.authorizationId,
            dayOf(source.startedAt, clock.timeZone),
          ),
        ),
      timeZone: clock.timeZone,
      taxOn: (endDay) => lineTaxOn(endDay, tax),
    },
  )
  const { seller, logo, paymentTermDays } = await currentOperator(db)
  const buyer = buyerOf(customer)
  const priced = lines.flatMap((line) => (line.priced ? [line.priced] : []))
  // An Invoice lies within one Tax Regime: the one of the day its Transactions
  // ended. A Draft without a priced line shows the regime of its last day.
  const regimeCodes = [...new Set(priced.map((line) => line.taxRegime))]
  const taxRegime =
    jurisdiction.taxRegimes.find(({ code }) => code === regimeCodes[0]) ??
    taxRegimeOn(jurisdiction, tax.taxRegimes, invoice.periodTo)
  const missingReferenceValues: MissingReferenceValue[] = [
    ...new Set(
      lines.flatMap((line) =>
        line.priced?.vatRateMissing && line.endedAt ? [dayOf(line.endedAt, clock.timeZone)] : [],
      ),
    ),
  ]
    .sort()
    .map((day) => ({ series: jurisdiction.vatRate.key, name: jurisdiction.vatRate.name, day }))
  // Which values came from an Override: recorded at Issue, printed nowhere.
  const overridesUsed: OverrideUse[] = [
    ...new Map(
      priced.flatMap((line) =>
        line.vatRateOverrideId !== null && line.vatRateBasisPoints !== null
          ? [
              [
                line.vatRateOverrideId,
                {
                  series: jurisdiction.vatRate.key,
                  overrideId: line.vatRateOverrideId,
                  value: line.vatRateBasisPoints,
                },
              ] as const,
            ]
          : [],
      ),
    ).values(),
  ]
  const issueBlockedBy: IssueBlocker[] = [
    ...missingInvoiceFields(
      taxRegime.mandatoryInvoiceFields,
      jurisdiction.operatorTaxIdentifiers,
      seller,
      buyer,
    ),
    ...(paymentTermDays === null ? (['paymentTerm'] as const) : []),
    ...(lines.some((line) => !line.priced) ? (['lineWithoutAmount'] as const) : []),
    ...(missingReferenceValues.length > 0 ? (['referenceValueMissing'] as const) : []),
    ...(regimeCodes.length > 1 ? (['twoTaxRegimes'] as const) : []),
  ]
  return {
    lines,
    // Of the lines a document prints: those that have an amount.
    stations: stationsOf(lines.filter((line) => line.priced)),
    totals: invoiceTotals(lines),
    seller,
    logo,
    paymentTermDays,
    buyer,
    taxRegime,
    missingReferenceValues,
    overridesUsed,
    issueBlockedBy,
  }
}

const regimeView = ({ code, name, chargesVat }: TaxRegime) => ({ code, name, chargesVat })

/** The Tax Regime frozen on an issued Invoice; the Jurisdiction of an instance never changes. */
function frozenRegime(jurisdiction: Jurisdiction, code: string | null): TaxRegime {
  const regime = jurisdiction.taxRegimes.find((each) => each.code === code)
  if (!regime) throw new Error(`the Jurisdiction ${jurisdiction.code} has no Tax Regime ${code}`)
  return regime
}

type DraftContent = Awaited<ReturnType<typeof draftContent>>

const lineView = (line: PricedLine): InvoiceLineView => ({
  transactionId: line.transactionId,
  startedAt: line.startedAt.toISOString(),
  endedAt: line.endedAt?.toISOString() ?? null,
  stationName: line.stationName,
  label: line.label,
  meterStartWh: line.meterStartWh,
  meterStopWh: line.meterStopWh,
  quantity: line.priced ? formatKwh(line.priced.quantityWh) : null,
  unitPrice: line.priced ? formatUnitPrice(line.priced.unitPriceE4) : null,
  flatFeeCents: line.priced?.flatFeeCents ?? null,
  amountCents: line.priced?.amountCents ?? null,
})

/** What the layout prints of a Draft: the lines that have an amount. */
function documentOf(
  invoice: InvoiceRow,
  content: DraftContent,
  issue: { number: string; issuedOn: Day } | undefined,
  { timeZone, jurisdiction }: Clock,
): InvoiceDocument {
  return {
    legal: invoiceLegal(jurisdiction, content.taxRegime),
    number: issue?.number ?? null,
    issuedOn: issue?.issuedOn ?? null,
    period: { from: invoice.periodFrom, to: invoice.periodTo },
    timeZone,
    seller: content.seller,
    logo: content.logo,
    buyer: content.buyer,
    stations: content.stations,
    payment: {
      termDays: content.paymentTermDays,
      dueOn:
        issue && content.paymentTermDays !== null
          ? dueDate(issue.issuedOn, content.paymentTermDays)
          : null,
      epcQrPayload: issue
        ? epcQrPayload({
            bank: content.seller.bank,
            currency: jurisdiction.currency,
            totalCents: content.totals.grossCents,
            reference: issue.number,
          })
        : null,
    },
    lines: content.lines.flatMap((line) =>
      line.priced && line.endedAt && line.meterStartWh !== null && line.meterStopWh !== null
        ? [
            {
              startedAt: line.startedAt,
              endedAt: line.endedAt,
              stationName: line.stationName,
              label: line.label,
              meterStartWh: line.meterStartWh,
              meterStopWh: line.meterStopWh,
              quantityWh: line.priced.quantityWh,
              unitPriceE4: line.priced.unitPriceE4,
              flatFeeCents: line.priced.flatFeeCents,
              amountCents: line.priced.amountCents,
            },
          ]
        : [],
    ),
    totals: content.totals,
  }
}

/** Every column of an Invoice but the PDF, which only the download reads. */
const { pdf: _pdf, ...withoutPdf } = getTableColumns(invoices)

async function invoiceRow(db: Db, id: string, lock = false): Promise<InvoiceRow> {
  const query = db.select(withoutPdf).from(invoices).where(eq(invoices.id, id))
  const [invoice] = await (lock ? query.for('update') : query)
  return invoice ?? refuse('notFound')
}

export function invoicing(db: Database, clock: Clock) {
  return {
    /**
     * Creates a Draft for a Customer and a Billing Period with the
     * Transactions that belong on it; refuses when there are none, since a
     * Draft never exists without lines.
     */
    async createDraft(customerId: string, period: Period): Promise<{ id: string }> {
      return db.transaction(async (tx) => {
        const [customer] = await tx.select().from(customers).where(eq(customers.id, customerId))
        if (!customer) refuse('notFound')
        const ofCustomer = await tx
          .select()
          .from(assignments)
          .where(eq(assignments.customerId, customerId))
        if (ofCustomer.length === 0) refuse('noTransactionsForDraft')

        // A day of the time zone lies within a day either side of the same day in UTC.
        const dayMs = 24 * 60 * 60 * 1000
        const earliest = new Date(new Date(`${period.from}T00:00:00Z`).getTime() - dayMs)
        const latest = new Date(new Date(`${period.to}T00:00:00Z`).getTime() + 2 * dayMs)
        const free = await tx
          .select()
          .from(transactions)
          .where(
            and(
              inArray(
                transactions.authorizationId,
                ofCustomer.map((assignment) => assignment.authorizationId),
              ),
              gte(transactions.startedAt, earliest),
              lt(transactions.startedAt, latest),
              // On no other Draft and no issued Invoice.
              notExists(
                tx
                  .select({ one: sql`1` })
                  .from(invoiceLines)
                  .where(eq(invoiceLines.transactionId, transactions.id)),
              ),
              // A Dismissed Transaction reaches no new Draft.
              notExists(
                tx
                  .select({ one: sql`1` })
                  .from(dismissals)
                  .where(
                    and(
                      eq(dismissals.transactionId, transactions.id),
                      isNull(dismissals.restoredAt),
                    ),
                  ),
              ),
            ),
          )
        const chosen = transactionsForDraft({
          transactions: free,
          assignments: ofCustomer,
          exemptions: await tx
            .select()
            .from(exemptions)
            .where(
              inArray(
                exemptions.authorizationId,
                ofCustomer.map((assignment) => assignment.authorizationId),
              ),
            ),
          priceVersionsOf: (await tariffResolution(tx)).priceVersionsOf,
          period,
          timeZone: clock.timeZone,
        })
        if (chosen.length === 0) refuse('noTransactionsForDraft')
        // An Invoice lies within one Tax Regime, which the end day of a Transaction
        // decides. One Draft per regime comes with the Price Kind; until then a
        // Draft over a switch is refused.
        const tax = await taxRules(tx, clock.jurisdiction)
        const regimes = new Set(
          chosen.map(
            (transaction) =>
              taxRegimeOn(
                clock.jurisdiction,
                tax.taxRegimes,
                dayOf(transaction.endedAt ?? transaction.startedAt, clock.timeZone),
              ).code,
          ),
        )
        if (regimes.size > 1) refuse('draftSpansTaxRegimes')

        const [draft] = await tx
          .insert(invoices)
          .values({
            customerId,
            periodFrom: period.from,
            periodTo: period.to,
            createdAt: clock.now(),
          })
          .returning({ id: invoices.id })
        if (!draft) throw new Error('the Draft was not written')
        await tx
          .insert(invoiceLines)
          .values(
            chosen.map((transaction) => ({ invoiceId: draft.id, transactionId: transaction.id })),
          )
        return draft
      })
    },

    /** A Draft priced as of now, or an issued Invoice as frozen. */
    async get(id: string): Promise<InvoiceView> {
      const invoice = await invoiceRow(db, id)
      const base = {
        id: invoice.id,
        state: invoice.state,
        number: invoice.number,
        period: { from: invoice.periodFrom, to: invoice.periodTo },
        issuedOn: invoice.issuedOn,
        issuedAt: invoice.issuedAt?.toISOString() ?? null,
        pdfSha256: invoice.pdfSha256,
        customerId: invoice.customerId,
      }
      if (invoice.state === 'draft') {
        const content = await draftContent(db, invoice, clock)
        return {
          ...base,
          issuedBy: null,
          paymentTermDays: content.paymentTermDays,
          dueOn: null,
          customer: content.buyer,
          operator: content.seller,
          lines: content.lines.map(lineView),
          totals: content.totals,
          taxRegime: regimeView(content.taxRegime),
          issueBlockedBy: content.issueBlockedBy,
          missingReferenceValues: content.missingReferenceValues,
        }
      }

      const frozen = await db
        .select()
        .from(invoiceLines)
        .where(eq(invoiceLines.invoiceId, id))
        .orderBy(asc(invoiceLines.position))
      const [issuer] = invoice.issuedBy
        ? await db
            .select({ displayName: users.displayName })
            .from(users)
            .where(eq(users.id, invoice.issuedBy))
        : []
      if (!invoice.buyer || !invoice.seller) throw new Error(`issued Invoice ${id} is incomplete`)
      return {
        ...base,
        issuedBy: issuer?.displayName ?? null,
        paymentTermDays: invoice.paymentTermDays,
        dueOn: invoice.dueOn,
        customer: invoice.buyer,
        operator: invoice.seller,
        lines: frozen.map((line) => ({
          transactionId: line.transactionId,
          startedAt: line.startedAt?.toISOString() ?? '',
          endedAt: line.endedAt?.toISOString() ?? null,
          stationName: line.stationName ?? '',
          label: line.label ?? '',
          meterStartWh: line.meterStartWh,
          meterStopWh: line.meterStopWh,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          flatFeeCents: line.flatFeeCents,
          amountCents: line.amountCents,
        })),
        totals: {
          grossCents: invoice.totalGrossCents ?? 0,
          vatCents: invoice.totalVatCents ?? 0,
          netCents: invoice.totalNetCents ?? 0,
          vatBreakdown: invoice.vatBreakdown ?? [],
        },
        taxRegime: regimeView(frozenRegime(clock.jurisdiction, invoice.taxRegime)),
        issueBlockedBy: [],
        missingReferenceValues: [],
      }
    },

    /** Drafts and issued Invoices, the newest first, optionally of one Customer. */
    async list(filter: { customerId?: string } = {}) {
      const rows = await db
        .select({ invoice: withoutPdf, customer: customers })
        .from(invoices)
        .innerJoin(customers, eq(customers.id, invoices.customerId))
        .where(filter.customerId ? eq(invoices.customerId, filter.customerId) : undefined)
        .orderBy(desc(invoices.createdAt), desc(invoices.number))
      return Promise.all(
        rows.map(async ({ invoice, customer }) => {
          const draft =
            invoice.state === 'draft' ? await draftContent(db, invoice, clock) : undefined
          return {
            id: invoice.id,
            state: invoice.state,
            number: invoice.number,
            period: { from: invoice.periodFrom, to: invoice.periodTo },
            issuedOn: invoice.issuedOn,
            customerId: invoice.customerId,
            customerName: invoice.buyer?.name ?? customer.name,
            customerNumber: customer.customerNumber,
            totalGrossCents: draft ? draft.totals.grossCents : (invoice.totalGrossCents ?? 0),
            issueBlocked: draft ? draft.issueBlockedBy.length > 0 : false,
          }
        }),
      )
    },

    /** Deletes a Draft; its Transactions can be on another Draft afterwards. */
    async deleteDraft(id: string): Promise<void> {
      await db.transaction(async (tx) => {
        const invoice = await invoiceRow(tx, id, true)
        if (invoice.state !== 'draft') refuse('notADraft')
        await tx.delete(invoices).where(eq(invoices.id, id))
      })
    },

    /** The preview of a Draft: the real rendering, made now and stored nowhere. */
    async previewPdf(id: string): Promise<Buffer> {
      const invoice = await invoiceRow(db, id)
      if (invoice.state !== 'draft') refuse('notADraft')
      const content = await draftContent(db, invoice, clock)
      return renderInvoicePdf(documentOf(invoice, content, undefined, clock))
    },

    /** The stored original of an issued Invoice. */
    async storedPdf(id: string): Promise<{ number: string; pdf: Buffer } | undefined> {
      const [stored] = await db
        .select({ number: invoices.number, pdf: invoices.pdf })
        .from(invoices)
        .where(and(eq(invoices.id, id), eq(invoices.state, 'issued')))
      return stored?.number && stored.pdf ? { number: stored.number, pdf: stored.pdf } : undefined
    },

    /**
     * Issue: the irreversible act of a User. It assigns the next number of the
     * Invoice range, sets the document date to today, freezes lines, Customer
     * and the Operator's master data, renders the PDF and stores it with its
     * SHA-256 hash, all or nothing: a refused Issue uses up no number.
     */
    async issue(id: string, user: SessionUser): Promise<void> {
      await db.transaction(async (tx) => {
        const invoice = await invoiceRow(tx, id, true)
        if (invoice.state !== 'draft') refuse('notADraft')
        // No Price Version changes from here on: what is frozen is what it says
        // when the Issue is done, and an edit that waited finds the line it priced.
        await tx.select({ id: priceVersions.id }).from(priceVersions).for('share')
        const content = await draftContent(tx, invoice, clock)
        if (content.issueBlockedBy.length > 0) refuse('issueBlocked')

        const issuedAt = clock.now()
        const issuedOn = dayOf(issuedAt, clock.timeZone)
        const number = await assignNumber(tx, 'invoice', issuedOn)

        for (const [index, line] of content.lines.entries()) {
          if (!line.priced) throw new Error('a line without an amount reached Issue')
          await tx
            .update(invoiceLines)
            .set({
              position: index + 1,
              startedAt: line.startedAt,
              endedAt: line.endedAt,
              stationName: line.stationName,
              label: line.label,
              meterStartWh: line.meterStartWh,
              meterStopWh: line.meterStopWh,
              quantity: formatKwh(line.priced.quantityWh),
              unitCode: UNIT_CODE,
              unitPrice: formatUnitPrice(line.priced.unitPriceE4),
              flatFeeCents: line.priced.flatFeeCents,
              priceVersionId: line.priced.priceVersionId,
              vatCategory: line.priced.vatCategory,
              vatRateBasisPoints: line.priced.vatRateBasisPoints,
              amountCents: line.priced.amountCents,
            })
            .where(eq(invoiceLines.id, line.lineId))
        }

        const document = documentOf(invoice, content, { number, issuedOn }, clock)
        const pdf = await renderInvoicePdf(document)
        await tx
          .update(invoices)
          .set({
            state: 'issued',
            number,
            issuedOn,
            issuedAt,
            issuedBy: user.id,
            jurisdiction: clock.jurisdiction.code,
            timeZone: clock.timeZone,
            currency: clock.jurisdiction.currency,
            taxRegime: content.taxRegime.code,
            overridesUsed: content.overridesUsed,
            priceKind: 'gross',
            seller: content.seller,
            logoId: content.logo?.id ?? null,
            paymentTermDays: content.paymentTermDays,
            dueOn: document.payment.dueOn,
            stations: content.stations,
            buyer: content.buyer,
            totalGrossCents: content.totals.grossCents,
            totalVatCents: content.totals.vatCents,
            totalNetCents: content.totals.netCents,
            vatBreakdown: content.totals.vatBreakdown,
            pdf,
            pdfSha256: createHash('sha256').update(pdf).digest('hex'),
          })
          .where(eq(invoices.id, id))
      })
    },
  }
}

export type Invoicing = ReturnType<typeof invoicing>
