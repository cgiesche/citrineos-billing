import { createHash } from 'node:crypto'
import { TRPCError } from '@trpc/server'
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
  not,
  notExists,
  sql,
} from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { LineBlock } from '../../shared/conditions.ts'
import type { Language } from '../../shared/i18n/index.ts'
import type { MeteringStatement } from '../../shared/metering-statement.ts'
import { refuseArchivedCustomer } from '../api/customer-removal.ts'
import { postgresErrorCode, refuse } from '../api/trpc.ts'
import type { SessionUser } from '../auth/sessions.ts'
import { releaseInForce } from '../billing/releases.ts'
import {
  assignmentCovering,
  billedQuantityWh,
  type Day,
  dayOf,
  formatKwh,
  formatUnitPrice,
  holdReasonOf,
  labelOf,
  type Period,
  parseUnitPrice,
} from '../billing/rules.ts'
import {
  lineTaxOn,
  missingInvoiceFields,
  regimeSpanOn,
  type TaxRules,
  taxRegimeOn,
} from '../billing/tax.ts'
import type { Database, Db } from '../db/client.ts'
import { holdCopyForIssue, holdTransactions } from '../db/locks.ts'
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
  type DiscrepancyView,
  discrepanciesOf,
  endDiscrepanciesOf,
  openDiscrepancyCounts,
} from '../discrepancies/discrepancies.ts'
import {
  type InvoiceDocument,
  invoiceLegal,
  type Logo,
  renderInvoicePdf,
} from '../documents/invoice-pdf.ts'
import type { InvoiceField, Jurisdiction, TaxRegime } from '../jurisdiction/jurisdiction.ts'
import { purgedDocument } from '../retention/stubs.ts'
import { negatedLine, negatedTotals } from './cancellation.ts'
import { type DraftKey, draftPlans, sameDraft } from './draft-split.ts'
import { assignNumber } from './number-ranges.ts'
import { dueDate, epcQrPayload, type PaymentStatus, paymentStatus } from './payment.ts'
import {
  type InvoiceTotals,
  invoiceTotals,
  type PricedLine,
  type PriceKind,
  priceLines,
} from './pricing.ts'
import { draftsForPeriod, issueAllCovers } from './run.ts'
import { tariffResolution } from './tariffs.ts'
import { taxRules } from './taxation.ts'

/**
 * Invoices from Draft to Issue (spec sections 5.1 to 5.3). A Draft names its
 * Transactions and nothing else: lines and totals are calculated whenever it
 * is shown. Issue freezes them, with the Customer and the Operator, and
 * stores the PDF. An issued Invoice is corrected only by a Cancellation
 * Invoice (section 5.5, ADR 0004); its payment status is a record beside it.
 */

/** The instance: its clock, its time zone and its Jurisdiction. */
type Clock = { timeZone: string; now: () => Date; jurisdiction: Jurisdiction }

/**
 * Why a Draft cannot be issued: master data the Tax Regime makes mandatory
 * is missing, there is no payment term, the Draft has a blocked line, which
 * has no amount, a Reference Value the Draft needs has neither a shipped
 * value nor an Override for the period, or its Transactions fall under two
 * Tax Regimes (spec sections 5.1, 5.2, 5.4).
 */
export type IssueBlocker =
  | InvoiceField
  | 'paymentTerm'
  | 'lineWithoutAmount'
  | 'referenceValueMissing'
  | 'twoTaxRegimes'
  | 'twoPriceKinds'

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
  /** On a Draft: why this is a blocked line, which has no amount. */
  blockedBy: LineBlock | null
}

/** The payment status of an issued Invoice with what the User recorded of the payment. */
export type InvoicePaymentView = PaymentStatus & {
  paidOn: Day | null
  /** Empty for none. */
  note: string
}

export type InvoiceView = {
  id: string
  /** An issued Invoice is cancelled once a Cancellation Invoice names it. */
  state: 'draft' | 'issued' | 'cancelled'
  kind: 'invoice' | 'cancellationInvoice'
  /** Absent on a Draft, on a cancelled Invoice and on a Cancellation Invoice. */
  payment: InvoicePaymentView | null
  /** On a Cancellation Invoice: the Invoice it cancels; without an id once a Purge took that. */
  cancels: { id: string | null; number: string; issuedOn: Day } | null
  /** On a Cancellation Invoice: why the User cancelled. */
  cancellationReason: string | null
  /** On a cancelled Invoice: its Cancellation Invoice and the reason. */
  cancelledBy: { id: string; number: string; issuedOn: Day; reason: string } | null
  number: string | null
  period: Period
  issuedOn: Day | null
  issuedAt: string | null
  /** The name of the User who issued it; on a Cancellation Invoice, who cancelled. */
  issuedBy: string | null
  pdfSha256: string | null
  customerId: string
  /**
   * The one language of the document: the document language of the Customer
   * as of now on a Draft, as frozen on an issued Invoice. A Cancellation
   * Invoice has the language of the Invoice it cancels.
   */
  language: Language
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
  /**
   * The Price Kind the Invoice lies within: its amounts are gross or net.
   * Absent under a Tax Regime without VAT, where it has no effect.
   */
  priceKind: PriceKind | null
  issueBlockedBy: IssueBlocker[]
  /** With the blocker `referenceValueMissing`: what is missing. */
  missingReferenceValues: MissingReferenceValue[]
  /**
   * On a Draft: how many Uninvoiced Transactions of its Customer and period
   * a refresh would pull in.
   */
  refreshable: number
  /**
   * The Discrepancies of an issued document that have not ended: the open
   * ones and the acknowledged ones (spec section 5.9).
   */
  discrepancies: DiscrepancyView[]
}

/** The unit of every quantity: kWh, by UN/ECE Recommendation 20. */
const UNIT_CODE = 'KWH'

/**
 * The Operator's master data as a document issued now in a language would
 * freeze it: the seller with the footer text of that language, the logo and
 * the payment term.
 */
export async function currentOperator(db: Db, language: Language) {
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
    footerText: row?.footerTexts[language] ?? '',
  }
  const logo: (Logo & { id: string }) | null = found?.logo ?? null
  return { seller, logo, paymentTermDays: row ? row.paymentTermDays : null }
}

const buyerOf = (customer: typeof customers.$inferSelect): FrozenBuyer => ({
  customerNumber: customer.customerNumber,
  kind: customer.kind,
  name: customer.name,
  contactPerson: customer.contactPerson,
  taxIdentifiers: customer.taxIdentifiers,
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
      released: releaseInForce,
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
    // A receipt-only Assignment prices no line of an Invoice (ADR 0002).
    .where(
      and(eq(assignments.customerId, invoice.customerId), eq(assignments.billingMode, 'invoiced')),
    )
  const tariffs = await tariffResolution(db)
  const { jurisdiction } = clock
  const tax = await taxRules(db, jurisdiction)

  const assignmentOf = (source: { authorizationId: string | null; startedAt: Date }) =>
    assignmentCovering(ofCustomer, source.authorizationId, dayOf(source.startedAt, clock.timeZone))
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
      // The Tariff of the Assignment that covers the start day, as it is now. A
      // line no Assignment of the Customer covers has left the Draft; should
      // one be met all the same, it has no price rather than a wrong one.
      priceVersionsOf: (source) => {
        const assignment = assignmentOf(source)
        return assignment ? tariffs.priceVersionsOf(assignment) : []
      },
      timeZone: clock.timeZone,
      taxOn: (endDay) => lineTaxOn(endDay, tax),
    },
  )
  // A document issued now has the document language of its Customer.
  const language = customer.documentLanguage
  const { seller, logo, paymentTermDays } = await currentOperator(db, language)
  const buyer = buyerOf(customer)
  const priced = lines.flatMap((line) => (line.priced ? [line.priced] : []))
  // An Invoice lies within one Tax Regime: the one of the day its Transactions
  // ended. A Draft without a priced line shows the regime of its last day.
  const regimeCodes = [...new Set(priced.map((line) => line.taxRegime))]
  const taxRegime =
    jurisdiction.taxRegimes.find(({ code }) => code === regimeCodes[0]) ??
    taxRegimeOn(jurisdiction, tax.taxRegimes, invoice.periodTo)
  // Under a Tax Regime with VAT it lies within one Price Kind too: the one its
  // Tariffs resolve to now. Without VAT the entered price is the price.
  const priceKinds = taxRegime.chargesVat
    ? [
        ...new Set(
          lines.flatMap((line) => {
            const assignment = line.priced && assignmentOf(line)
            return assignment ? [tariffs.priceKindOf(assignment)] : []
          }),
        ),
      ]
    : []
  const priceKind: PriceKind = taxRegime.chargesVat
    ? (priceKinds[0] ?? invoice.priceKind ?? 'gross')
    : 'gross'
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
    ...(priceKinds.length > 1 ? (['twoPriceKinds'] as const) : []),
  ]
  return {
    lines,
    // Of the lines a document prints: those that have an amount.
    stations: stationsOf(lines.filter((line) => line.priced)),
    totals: invoiceTotals(lines, priceKind),
    priceKind,
    language,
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

/** The Price Kind as shown: there is none under a Tax Regime without VAT. */
const priceKindUnder = (regime: TaxRegime, priceKind: PriceKind | null): PriceKind | null =>
  regime.chargesVat ? priceKind : null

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
  blockedBy: line.priced ? null : blockOf(line),
})

/** Why a line has no amount: its Transaction is held, or it has no price. */
function blockOf(line: PricedLine): LineBlock {
  const hold = billedQuantityWh(line) === undefined ? holdReasonOf(line) : undefined
  return hold ? { reason: 'held', hold } : { reason: 'noPrice' }
}

/** What the layout prints of a Draft: the lines that have an amount. */
function documentOf(
  invoice: InvoiceRow,
  content: DraftContent,
  issue: { number: string; issuedOn: Day } | undefined,
  { timeZone, jurisdiction, now }: Clock,
): InvoiceDocument {
  return {
    language: content.language,
    legal: invoiceLegal(jurisdiction, content.taxRegime, content.language),
    number: issue?.number ?? null,
    issuedOn: issue?.issuedOn ?? null,
    cancels: null,
    period: { from: invoice.periodFrom, to: invoice.periodTo },
    priceKind: content.priceKind,
    timeZone,
    seller: content.seller,
    logo: content.logo,
    buyer: content.buyer,
    stations: content.stations,
    payment: {
      termDays: content.paymentTermDays,
      // The preview of a Draft is the real rendering (spec section 5.1): it
      // states the due date an Issue today would give it.
      dueOn:
        content.paymentTermDays === null
          ? null
          : dueDate(issue?.issuedOn ?? dayOf(now(), timeZone), content.paymentTermDays),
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

/**
 * The Uninvoiced Transactions whose start day lies in a requested period, as
 * the Drafts they make, in the order of the Customer Numbers: per Customer
 * one Draft per Tax Regime its Transactions ended under, with the period cut
 * at the switch day, and under a regime with VAT one per Price Kind (spec
 * sections 5.4 and 7.1). It is what new Drafts hold and what a refresh pulls
 * in, whatever Drafts there are. A Transaction that is held, has no price,
 * is dismissed or exempt, or is on a Draft or an issued Invoice is never
 * among them. Asked for one Customer, it holds the Drafts of that Customer.
 */
async function uninvoiced(db: Db, period: Period, clock: Clock, customerId?: string) {
  const { timeZone, jurisdiction } = clock
  const assigned = await db
    .select(getTableColumns(assignments))
    .from(assignments)
    .innerJoin(customers, eq(customers.id, assignments.customerId))
    // Only an invoiced Assignment brings a Transaction onto an Invoice: a
    // receipt-only one is valued by its Cost Basis, never by a Tariff (ADR 0002).
    .where(
      and(
        eq(assignments.billingMode, 'invoiced'),
        // Nothing is created for an Archived Customer (spec section 12.1).
        isNull(customers.archivedAt),
        customerId ? eq(assignments.customerId, customerId) : undefined,
      ),
    )
    .orderBy(asc(customers.customerNumber))
  if (assigned.length === 0) return []
  const ofAuthorizations = [...new Set(assigned.map((assignment) => assignment.authorizationId))]

  // A day of the time zone lies within a day either side of the same day in UTC.
  const dayMs = 24 * 60 * 60 * 1000
  const earliest = new Date(new Date(`${period.from}T00:00:00Z`).getTime() - dayMs)
  const latest = new Date(new Date(`${period.to}T00:00:00Z`).getTime() + 2 * dayMs)
  const free = await db
    .select({ ...getTableColumns(transactions), released: releaseInForce })
    .from(transactions)
    .where(
      and(
        inArray(transactions.authorizationId, ofAuthorizations),
        gte(transactions.startedAt, earliest),
        lt(transactions.startedAt, latest),
        // On no other Draft and no issued Invoice that is not cancelled.
        notExists(
          db
            .select({ one: sql`1` })
            .from(invoiceLines)
            .where(
              and(eq(invoiceLines.transactionId, transactions.id), not(invoiceLines.released)),
            ),
        ),
        // A Dismissed Transaction reaches no Draft.
        notExists(
          db
            .select({ one: sql`1` })
            .from(dismissals)
            .where(
              and(eq(dismissals.transactionId, transactions.id), isNull(dismissals.restoredAt)),
            ),
        ),
      ),
    )
  const { priceVersionsOf, priceKindOf } = await tariffResolution(db)
  const tax = await taxRules(db, jurisdiction)
  return draftsForPeriod({
    transactions: free,
    assignments: assigned,
    exemptions: await db
      .select()
      .from(exemptions)
      .where(inArray(exemptions.authorizationId, ofAuthorizations)),
    priceVersionsOf,
    period,
    timeZone,
  }).flatMap(({ customerId: ofCustomer, transactions: free }) => {
    const assignmentsOf = assigned.filter((assignment) => assignment.customerId === ofCustomer)
    return draftPlans(free, {
      requested: period,
      // The end day decides the Tax Regime (spec section 4.1).
      regimeSpanOf: (transaction) =>
        regimeSpanOn(
          jurisdiction,
          tax.taxRegimes,
          dayOf(transaction.endedAt ?? transaction.startedAt, timeZone),
        ),
      priceKindOf: (transaction) => {
        const assignment = assignmentCovering(
          assignmentsOf,
          transaction.authorizationId,
          dayOf(transaction.startedAt, timeZone),
        )
        if (!assignment) throw new Error('an Uninvoiced Transaction has an Assignment')
        return priceKindOf(assignment)
      },
    }).map((plan) => ({
      ...plan,
      customerId: ofCustomer,
      requested: period,
      /** The Customer's Assignments and the Price Versions that price their Transactions. */
      assignments: assignmentsOf,
      priceVersionsOf,
    }))
  })
}

type DraftColumns = Pick<
  InvoiceRow,
  'customerId' | 'periodFrom' | 'periodTo' | 'requestedFrom' | 'requestedTo' | 'priceKind'
>

/**
 * What tells a Draft from the other Drafts of its Customer: the period it
 * was requested for, its Billing Period and, where the Tax Regime of that
 * period has VAT, its Price Kind.
 */
function draftKeyOf(invoice: DraftColumns, tax: TaxRules): DraftKey {
  const period = { from: invoice.periodFrom, to: invoice.periodTo }
  const { regime } = regimeSpanOn(tax.jurisdiction, tax.taxRegimes, invoice.periodFrom)
  return {
    customerId: invoice.customerId,
    period,
    requested:
      invoice.requestedFrom && invoice.requestedTo
        ? { from: invoice.requestedFrom, to: invoice.requestedTo }
        : period,
    priceKind: priceKindUnder(regime, invoice.priceKind),
  }
}

/**
 * The Uninvoiced Transactions that belong on a Draft: those of its Customer
 * that start in the period it was requested for, ended under its Tax Regime
 * and, where that has VAT, are priced by a Tariff of its Price Kind.
 */
async function uninvoicedFor(db: Db, invoice: InvoiceRow, clock: Clock) {
  const key = draftKeyOf(invoice, await taxRules(db, clock.jurisdiction))
  const plans = await uninvoiced(db, key.requested, clock, invoice.customerId)
  return plans.find((plan) => sameDraft(plan, key))?.transactions ?? []
}

/**
 * The Drafts "Create Drafts for a period" has to create: those no Draft
 * stands for yet. Where a Customer has the very Draft already, its refresh
 * pulls the Transactions in (spec section 5.1).
 */
async function draftsToCreate(db: Db, period: Period, clock: Clock, customerId?: string) {
  const tax = await taxRules(db, clock.jurisdiction)
  const drafts = (
    await db
      .select({
        customerId: invoices.customerId,
        periodFrom: invoices.periodFrom,
        periodTo: invoices.periodTo,
        requestedFrom: invoices.requestedFrom,
        requestedTo: invoices.requestedTo,
        priceKind: invoices.priceKind,
      })
      .from(invoices)
      .where(eq(invoices.state, 'draft'))
  ).map((draft) => draftKeyOf(draft, tax))
  return (await uninvoiced(db, period, clock, customerId)).filter(
    (plan) => !drafts.some((draft) => sameDraft(draft, plan)),
  )
}

/** What one document shows of another it cancels or is cancelled by. */
const documentReference = {
  id: invoices.id,
  number: invoices.number,
  issuedOn: invoices.issuedOn,
  reason: invoices.cancellationReason,
}

const kindOf = (invoice: { cancelsInvoiceId: string | null }): InvoiceView['kind'] =>
  invoice.cancelsInvoiceId === null ? 'invoice' : 'cancellationInvoice'

/** The payment status as of today; a Draft has none. */
const paymentOf = (invoice: InvoiceRow, cancelled: boolean, clock: Clock) =>
  invoice.state === 'draft'
    ? null
    : paymentStatus(
        {
          cancellationInvoice: invoice.cancelsInvoiceId !== null,
          cancelled,
          paidOn: invoice.paidOn,
          dueOn: invoice.dueOn,
        },
        dayOf(clock.now(), clock.timeZone),
      )

export function invoicing(db: Database, clock: Clock) {
  /** Locks an issued Invoice that has a payment status, for setting it. */
  async function lockPayable(tx: Db, id: string) {
    const invoice = await invoiceRow(tx, id, true)
    if (invoice.state !== 'issued') refuse('notAnIssuedInvoice')
    const [cancellation] = await tx
      .select({ id: invoices.id })
      .from(invoices)
      .where(eq(invoices.cancelsInvoiceId, id))
    if (invoice.cancelsInvoiceId !== null || cancellation) refuse('noPaymentStatus')
  }

  const service = {
    /**
     * Creates the Drafts of a Customer for a requested period with the
     * Uninvoiced Transactions that belong on them: one Draft as a rule, one
     * per Tax Regime where the Transactions fall under two, each with the
     * period cut at the switch day, and under a regime with VAT one per Price
     * Kind. They come in the order of their periods, gross before net. Asked
     * for those that are `missing`, it leaves out a Draft there is already.
     * Refuses when there are no Transactions, since a Draft never exists
     * without lines.
     */
    async createDraftsFor(
      customerId: string,
      period: Period,
      missing = false,
    ): Promise<{ id: string }[]> {
      return db.transaction(async (tx) => {
        await refuseArchivedCustomer(tx, customerId)
        const plans = missing
          ? await draftsToCreate(tx, period, clock, customerId)
          : await uninvoiced(tx, period, clock, customerId)
        if (plans.length === 0) refuse('noTransactionsForDraft')

        const drafts: { id: string }[] = []
        for (const plan of plans) {
          const cut = plan.period.from !== period.from || plan.period.to !== period.to
          const [draft] = await tx
            .insert(invoices)
            .values({
              customerId,
              periodFrom: plan.period.from,
              periodTo: plan.period.to,
              requestedFrom: cut ? period.from : null,
              requestedTo: cut ? period.to : null,
              priceKind: plan.priceKind,
              createdAt: clock.now(),
            })
            .returning({ id: invoices.id })
          if (!draft) throw new Error('the Draft was not written')
          await tx.insert(invoiceLines).values(
            plan.transactions.map((transaction) => ({
              invoiceId: draft.id,
              transactionId: transaction.id,
            })),
          )
          drafts.push(draft)
        }
        return drafts
      })
    },

    /** A Draft priced as of now, or an issued Invoice or Cancellation Invoice as frozen. */
    async get(id: string): Promise<InvoiceView> {
      const invoice = await invoiceRow(db, id)
      const [cancellation] = await db
        .select(documentReference)
        .from(invoices)
        .where(eq(invoices.cancelsInvoiceId, id))
      const [original] = invoice.cancelsInvoiceId
        ? await db
            .select(documentReference)
            .from(invoices)
            .where(eq(invoices.id, invoice.cancelsInvoiceId))
        : []
      // A Purge may have taken the Invoice a Cancellation Invoice cancels: its stub names it.
      const purged =
        invoice.cancelsInvoiceId && !original
          ? await purgedDocument(db, invoice.cancelsInvoiceId)
          : undefined
      const status = paymentOf(invoice, cancellation !== undefined, clock)
      const base = {
        id: invoice.id,
        state: cancellation ? ('cancelled' as const) : invoice.state,
        kind: kindOf(invoice),
        payment: status && { ...status, paidOn: invoice.paidOn, note: invoice.paymentNote },
        cancels:
          original?.number && original.issuedOn
            ? { id: original.id, number: original.number, issuedOn: original.issuedOn }
            : purged
              ? { id: null, ...purged }
              : null,
        cancellationReason: invoice.cancellationReason,
        cancelledBy:
          cancellation?.number && cancellation.issuedOn
            ? {
                id: cancellation.id,
                number: cancellation.number,
                issuedOn: cancellation.issuedOn,
                reason: cancellation.reason ?? '',
              }
            : null,
        number: invoice.number,
        period: { from: invoice.periodFrom, to: invoice.periodTo },
        issuedOn: invoice.issuedOn,
        issuedAt: invoice.issuedAt?.toISOString() ?? null,
        pdfSha256: invoice.pdfSha256,
        customerId: invoice.customerId,
        discrepancies:
          invoice.state === 'draft' ? [] : await discrepanciesOf(db, { invoiceId: id }),
      }
      if (invoice.state === 'draft') {
        const content = await draftContent(db, invoice, clock)
        return {
          ...base,
          issuedBy: null,
          language: content.language,
          paymentTermDays: content.paymentTermDays,
          dueOn: null,
          customer: content.buyer,
          operator: content.seller,
          lines: content.lines.map(lineView),
          totals: content.totals,
          taxRegime: regimeView(content.taxRegime),
          priceKind: priceKindUnder(content.taxRegime, content.priceKind),
          issueBlockedBy: content.issueBlockedBy,
          missingReferenceValues: content.missingReferenceValues,
          refreshable: (await uninvoicedFor(db, invoice, clock)).length,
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
      if (!invoice.buyer || !invoice.seller || !invoice.language)
        throw new Error(`issued Invoice ${id} is incomplete`)
      const regime = frozenRegime(clock.jurisdiction, invoice.taxRegime)
      return {
        ...base,
        issuedBy: issuer?.displayName ?? null,
        language: invoice.language,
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
          blockedBy: null,
        })),
        totals: {
          grossCents: invoice.totalGrossCents ?? 0,
          vatCents: invoice.totalVatCents ?? 0,
          netCents: invoice.totalNetCents ?? 0,
          vatBreakdown: invoice.vatBreakdown ?? [],
        },
        taxRegime: regimeView(regime),
        priceKind: priceKindUnder(regime, invoice.priceKind),
        issueBlockedBy: [],
        missingReferenceValues: [],
        refreshable: 0,
      }
    },

    /**
     * Drafts, issued Invoices and Cancellation Invoices, the newest first,
     * optionally of one Customer.
     */
    async list(filter: { customerId?: string } = {}) {
      const cancellation = alias(invoices, 'cancellation')
      const rows = await db
        .select({ invoice: withoutPdf, customer: customers, cancelledBy: cancellation.id })
        .from(invoices)
        .innerJoin(customers, eq(customers.id, invoices.customerId))
        .leftJoin(cancellation, eq(cancellation.cancelsInvoiceId, invoices.id))
        .where(filter.customerId ? eq(invoices.customerId, filter.customerId) : undefined)
        .orderBy(desc(invoices.createdAt), desc(invoices.number))
      const open = (await openDiscrepancyCounts(db)).invoices
      return Promise.all(
        rows.map(async ({ invoice, customer, cancelledBy }) => {
          const draft =
            invoice.state === 'draft' ? await draftContent(db, invoice, clock) : undefined
          return {
            id: invoice.id,
            state: cancelledBy ? ('cancelled' as const) : invoice.state,
            kind: kindOf(invoice),
            payment: paymentOf(invoice, cancelledBy !== null, clock),
            number: invoice.number,
            period: { from: invoice.periodFrom, to: invoice.periodTo },
            issuedOn: invoice.issuedOn,
            /** The moment of Issue, which orders a list of issued documents. */
            issuedAt: invoice.issuedAt,
            dueOn: invoice.dueOn,
            customerId: invoice.customerId,
            customerName: invoice.buyer?.name ?? customer.name,
            customerNumber: customer.customerNumber,
            totalGrossCents: draft ? draft.totals.grossCents : (invoice.totalGrossCents ?? 0),
            /** The Price Kind, which tags a Draft; none under a Tax Regime without VAT. */
            priceKind: draft
              ? priceKindUnder(draft.taxRegime, draft.priceKind)
              : priceKindUnder(
                  frozenRegime(clock.jurisdiction, invoice.taxRegime),
                  invoice.priceKind,
                ),
            issueBlocked: draft ? draft.issueBlockedBy.length > 0 : false,
            /** A Draft with a blocked line: it cannot be issued until the line is dealt with. */
            blockedLine: draft ? draft.lines.some((line) => !line.priced) : false,
            /** How many Discrepancies of the document are open: what its badge counts. */
            openDiscrepancies: open.get(invoice.id) ?? 0,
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

    /**
     * Refreshes a Draft: pulls in the Uninvoiced Transactions of its Customer
     * and period that belong on it, those that came after it was created and
     * those removed from it since, unless they are dismissed. One that ended
     * under another Tax Regime or is priced by a Tariff of the other Price
     * Kind belongs on another Draft and is left alone.
     */
    async refreshDraft(id: string): Promise<{ added: number }> {
      return db.transaction(async (tx) => {
        // The Transactions it may take are held before the Draft is: a dismissal
        // under way is waited for here. One that turns up only afterwards is left
        // for the next refresh.
        const candidates = await uninvoicedFor(tx, await invoiceRow(tx, id), clock)
        const held = await holdTransactions(
          tx,
          candidates.map((transaction) => transaction.id),
        )
        const invoice = await invoiceRow(tx, id, true)
        if (invoice.state !== 'draft') refuse('notADraft')
        const found = (await uninvoicedFor(tx, invoice, clock)).filter((transaction) =>
          held.has(transaction.id),
        )
        if (found.length > 0) {
          await tx
            .insert(invoiceLines)
            .values(found.map((transaction) => ({ invoiceId: id, transactionId: transaction.id })))
        }
        return { added: found.length }
      })
    },

    /**
     * Removes a Transaction from a Draft by hand, a blocked line included; it
     * is whatever it is without the Draft again, an Uninvoiced Transaction as
     * a rule. A Draft that loses its last line this way is deleted at once.
     */
    async removeLine(id: string, transactionId: string): Promise<{ draftDeleted: boolean }> {
      return db.transaction(async (tx) => {
        const invoice = await invoiceRow(tx, id, true)
        if (invoice.state !== 'draft') refuse('notADraft')
        const removed = await tx
          .delete(invoiceLines)
          .where(and(eq(invoiceLines.invoiceId, id), eq(invoiceLines.transactionId, transactionId)))
          .returning({ id: invoiceLines.id })
        if (removed.length === 0) refuse('notFound')
        const [left] = await tx
          .select({ id: invoiceLines.id })
          .from(invoiceLines)
          .where(eq(invoiceLines.invoiceId, id))
          .limit(1)
        if (left) return { draftDeleted: false }
        await tx.delete(invoices).where(eq(invoices.id, id))
        return { draftDeleted: true }
      })
    },

    /**
     * The preview of a Draft: the real rendering, made now and stored nowhere,
     * in the document language of the Customer as of now.
     */
    async previewPdf(id: string): Promise<{ language: Language; pdf: Buffer }> {
      const invoice = await invoiceRow(db, id)
      if (invoice.state !== 'draft') refuse('notADraft')
      const content = await draftContent(db, invoice, clock)
      return {
        language: content.language,
        pdf: await renderInvoicePdf(documentOf(invoice, content, undefined, clock)),
      }
    },

    /** The stored original of an issued Invoice or Cancellation Invoice. */
    async storedPdf(
      id: string,
    ): Promise<
      { number: string; kind: InvoiceView['kind']; language: Language; pdf: Buffer } | undefined
    > {
      const [stored] = await db
        .select({
          number: invoices.number,
          language: invoices.language,
          cancelsInvoiceId: invoices.cancelsInvoiceId,
          pdf: invoices.pdf,
        })
        .from(invoices)
        .where(and(eq(invoices.id, id), eq(invoices.state, 'issued')))
      return stored?.number && stored.language && stored.pdf
        ? {
            number: stored.number,
            kind: kindOf(stored),
            language: stored.language,
            pdf: stored.pdf,
          }
        : undefined
    },

    /**
     * Issue: the irreversible act of a User. It assigns the next number of the
     * Invoice range, sets the document date to today, freezes lines, Customer,
     * the Operator's master data and the language, renders the PDF and stores it with its
     * SHA-256 hash, all or nothing: a refused Issue uses up no number.
     */
    async issue(id: string, user: SessionUser): Promise<void> {
      await db.transaction(async (tx) => {
        // The copy of its Transactions does not change until the Issue is done:
        // a sync either came before, or compares with what is frozen here.
        await holdCopyForIssue(tx)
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
            language: content.language,
            taxRegime: content.taxRegime.code,
            overridesUsed: content.overridesUsed,
            priceKind: content.priceKind,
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

    /**
     * Cancels an issued Invoice: the act of a User, with a reason. There is no
     * Draft. The Cancellation Invoice is issued at once with the next number
     * of the Invoice range and today's date; it repeats what the original
     * froze, its language included, with negated amounts, and releases the Transactions of the
     * original, which is not touched. All or nothing: a refused cancellation
     * uses up no number.
     */
    async cancel(id: string, reason: string, user: SessionUser): Promise<{ id: string }> {
      return db.transaction(async (tx) => {
        const original = await invoiceRow(tx, id, true)
        if (original.state !== 'issued') refuse('notAnIssuedInvoice')
        if (original.cancelsInvoiceId !== null) refuse('cancellationInvoiceCannotBeCancelled')
        const [already] = await tx
          .select({ id: invoices.id })
          .from(invoices)
          .where(eq(invoices.cancelsInvoiceId, id))
        if (already) refuse('invoiceAlreadyCancelled')
        const {
          number: originalNumber,
          issuedOn: originalIssuedOn,
          seller,
          buyer,
          // Whatever the document language of the Customer is by now. The seller
          // it froze holds the footer text of this language.
          language,
        } = original
        if (
          !originalNumber ||
          !originalIssuedOn ||
          !seller ||
          !buyer ||
          !language ||
          !original.timeZone
        )
          throw new Error(`issued Invoice ${id} is incomplete`)

        const lines = (
          await tx
            .select()
            .from(invoiceLines)
            .where(eq(invoiceLines.invoiceId, id))
            .orderBy(asc(invoiceLines.position))
        ).map(({ id: _id, flatFeeCents, amountCents, ...line }) => {
          if (amountCents === null) throw new Error(`a line of Invoice ${id} is not frozen`)
          return negatedLine({ ...line, flatFeeCents: flatFeeCents ?? 0, amountCents })
        })
        const totals = negatedTotals({
          grossCents: original.totalGrossCents ?? 0,
          vatCents: original.totalVatCents ?? 0,
          netCents: original.totalNetCents ?? 0,
          vatBreakdown: original.vatBreakdown ?? [],
        })

        const issuedAt = clock.now()
        const issuedOn = dayOf(issuedAt, clock.timeZone)
        const number = await assignNumber(tx, 'invoice', issuedOn)

        // Like every Invoice it is a Draft until it is issued, here within the same transaction.
        const [cancellation] = await tx
          .insert(invoices)
          .values({
            customerId: original.customerId,
            periodFrom: original.periodFrom,
            periodTo: original.periodTo,
            createdAt: issuedAt,
            cancelsInvoiceId: id,
            cancellationReason: reason,
          })
          .returning({ id: invoices.id })
        if (!cancellation) throw new Error('the Cancellation Invoice was not written')
        // The Transactions of the original are Uninvoiced again.
        await tx.update(invoiceLines).set({ released: true }).where(eq(invoiceLines.invoiceId, id))
        // Its Discrepancies are closed with it (spec section 5.9).
        await endDiscrepanciesOf(tx, { invoiceId: id }, issuedAt)
        await tx
          .insert(invoiceLines)
          .values(lines.map((line) => ({ ...line, invoiceId: cancellation.id, released: true })))

        const [logo] = original.logoId
          ? await tx.select().from(logos).where(eq(logos.id, original.logoId))
          : []
        const pdf = await renderInvoicePdf({
          language,
          // It is taxed as the Invoice it cancels was, whatever the Tax Regime is today.
          legal: invoiceLegal(
            clock.jurisdiction,
            frozenRegime(clock.jurisdiction, original.taxRegime),
            language,
          ),
          number,
          issuedOn,
          cancels: { number: originalNumber, issuedOn: originalIssuedOn },
          period: { from: original.periodFrom, to: original.periodTo },
          priceKind: original.priceKind ?? 'gross',
          timeZone: original.timeZone,
          seller,
          logo: logo ?? null,
          buyer,
          stations: original.stations ?? [],
          // A Cancellation Invoice asks for no payment.
          payment: { termDays: null, dueOn: null, epcQrPayload: null },
          lines: lines.map((line) => {
            const unitPriceE4 = line.unitPrice === null ? undefined : parseUnitPrice(line.unitPrice)
            if (
              !line.startedAt ||
              !line.endedAt ||
              line.meterStartWh === null ||
              line.meterStopWh === null ||
              line.quantity === null ||
              unitPriceE4 === undefined
            )
              throw new Error(`a line of Invoice ${id} is not frozen`)
            return {
              startedAt: line.startedAt,
              endedAt: line.endedAt,
              stationName: line.stationName ?? '',
              label: line.label ?? '',
              meterStartWh: line.meterStartWh,
              meterStopWh: line.meterStopWh,
              quantityWh: Math.round(Number(line.quantity) * 1000),
              unitPriceE4,
              flatFeeCents: line.flatFeeCents,
              amountCents: line.amountCents,
            }
          }),
          totals,
        })
        await tx
          .update(invoices)
          .set({
            state: 'issued',
            number,
            issuedOn,
            issuedAt,
            issuedBy: user.id,
            jurisdiction: original.jurisdiction,
            timeZone: original.timeZone,
            currency: original.currency,
            language,
            taxRegime: original.taxRegime,
            priceKind: original.priceKind,
            seller,
            logoId: original.logoId,
            stations: original.stations,
            buyer,
            totalGrossCents: totals.grossCents,
            totalVatCents: totals.vatCents,
            totalNetCents: totals.netCents,
            vatBreakdown: totals.vatBreakdown,
            pdf,
            pdfSha256: createHash('sha256').update(pdf).digest('hex'),
          })
          .where(eq(invoices.id, cancellation.id))
        return cancellation
      })
    },

    /** Marks an issued Invoice as paid on a day, with an optional note. It names no User. */
    async markPaid(id: string, paidOn: Day, note: string): Promise<void> {
      await db.transaction(async (tx) => {
        await lockPayable(tx, id)
        await tx.update(invoices).set({ paidOn, paymentNote: note }).where(eq(invoices.id, id))
      })
    },

    /** Marks an issued Invoice as open again: paid date and note are gone. */
    async markOpen(id: string): Promise<void> {
      await db.transaction(async (tx) => {
        await lockPayable(tx, id)
        await tx.update(invoices).set({ paidOn: null, paymentNote: '' }).where(eq(invoices.id, id))
      })
    },

    /**
     * The Drafts "Create Drafts for a period" would create now, each with the
     * total it would have: one per Customer with Uninvoiced Transactions in
     * the period as a rule, one per Tax Regime where its Transactions fall
     * under two, each with the period cut at the switch day, and under a
     * regime with VAT one per Price Kind (spec section 7.1).
     */
    async draftsDue(period: Period): Promise<{
      /** The switch days at which a Draft of the run begins. */
      switchDays: Day[]
      drafts: { customerId: string; period: Period; totalGrossCents: number }[]
    }> {
      const tax = await taxRules(db, clock.jurisdiction)
      const drafts = (await draftsToCreate(db, period, clock)).map((draft) => {
        const lines = priceLines(
          draft.transactions.map((transaction) => ({
            ...transaction,
            transactionId: transaction.id,
            stationName: transaction.stationName ?? '',
            label: '',
          })),
          {
            priceVersionsOf: (source) => {
              const assignment = assignmentCovering(
                draft.assignments,
                source.authorizationId,
                dayOf(source.startedAt, clock.timeZone),
              )
              return assignment ? draft.priceVersionsOf(assignment) : []
            },
            timeZone: clock.timeZone,
            taxOn: (endDay) => lineTaxOn(endDay, tax),
          },
        )
        return {
          customerId: draft.customerId,
          period: draft.period,
          totalGrossCents: invoiceTotals(lines, draft.priceKind ?? 'gross').grossCents,
        }
      })
      const switchDays = new Set(
        drafts.map((draft) => draft.period.from).filter((from) => from > period.from),
      )
      return { switchDays: [...switchDays].sort(), drafts }
    },

    /**
     * "Create Drafts for a period": the Drafts of every Customer with
     * Uninvoiced Transactions in the period, in the order of the Customer
     * Numbers. A Customer whose Transactions another Draft took in the same
     * moment gets none.
     */
    async createDrafts(period: Period): Promise<{ created: number }> {
      let created = 0
      const due = await draftsToCreate(db, period, clock)
      for (const customerId of new Set(due.map((draft) => draft.customerId))) {
        try {
          created += (await service.createDraftsFor(customerId, period, true)).length
        } catch (error) {
          if (!(error instanceof TRPCError) && postgresErrorCode(error) !== '23505') throw error
        }
      }
      return { created }
    },

    /**
     * "Issue all": issues every Draft without missing data, one after
     * another in the order of the Customer Numbers, each as its own Issue by
     * the User. A Draft with missing data, a blocked line included, is
     * skipped, and so is one that can no longer be issued when its turn comes.
     */
    async issueAll(user: SessionUser): Promise<{ issued: string[]; skipped: string[] }> {
      const rows = await db
        .select({ invoice: withoutPdf })
        .from(invoices)
        .innerJoin(customers, eq(customers.id, invoices.customerId))
        .where(eq(invoices.state, 'draft'))
        .orderBy(asc(customers.customerNumber), asc(invoices.periodFrom), asc(invoices.createdAt))
      const drafts: { id: string; issueBlockedBy: IssueBlocker[] }[] = []
      for (const { invoice } of rows) {
        const { issueBlockedBy } = await draftContent(db, invoice, clock)
        drafts.push({ id: invoice.id, issueBlockedBy })
      }
      const { covered, skipped } = issueAllCovers(drafts)
      const issued: string[] = []
      for (const id of covered) {
        try {
          await service.issue(id, user)
          issued.push(id)
        } catch (error) {
          // Refused after all: it changed, or went, since it was looked at.
          if (!(error instanceof TRPCError)) throw error
          skipped.push(id)
        }
      }
      return { issued, skipped }
    },
  }
  return service
}

export type Invoicing = ReturnType<typeof invoicing>
