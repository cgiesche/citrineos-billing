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
  isNotNull,
  isNull,
  lt,
  not,
  notExists,
  sql,
} from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { LineBlock } from '../../shared/conditions.ts'
import { yearOf } from '../../shared/days.ts'
import type { Language } from '../../shared/i18n/index.ts'
import { refuseArchivedCustomer } from '../api/customer-removal.ts'
import { isNoTransactionsForDraft, postgresErrorCode, refuse } from '../api/trpc.ts'
import type { SessionUser } from '../auth/sessions.ts'
import { type CostBasis, methodOn } from '../billing/cost-basis.ts'
import { costBasisResolution } from '../billing/cost-basis-resolution.ts'
import { releaseInForce } from '../billing/releases.ts'
import {
  billedQuantityWh,
  covers,
  type Day,
  dayOf,
  formatKwh,
  formatUnitPrice,
  labelOf,
  lineBlockOf,
  type Period,
  UNIT_CODE,
} from '../billing/rules.ts'
import { missingInvoiceFields } from '../billing/tax.ts'
import type { Database, Db } from '../db/client.ts'
import { holdCopyForIssue, holdTransactions } from '../db/locks.ts'
import {
  assignments,
  authorizations,
  chargingReceiptLines,
  chargingReceipts,
  customers,
  dismissals,
  type FrozenCostBasis,
  type FrozenCustomer,
  type FrozenIssuer,
  type FrozenReceiptStation,
  invoiceLines,
  type OverrideUse,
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
  type ChargingReceiptDocument,
  chargingReceiptLegal,
  renderChargingReceiptPdf,
} from '../documents/charging-receipt-pdf.ts'
import type { Instance } from '../instance.ts'
import { currentOperator } from '../invoicing/invoices.ts'
import { assignNumber } from '../invoicing/number-ranges.ts'
import { issueCovered } from '../invoicing/run.ts'
import type { StatutoryCostBasis } from '../jurisdiction/jurisdiction.ts'
import { purgedDocument } from '../retention/stubs.ts'
import {
  householdPricesIn,
  type MonthlySubtotal,
  monthlySubtotals,
  receiptPeriods,
  receiptTotalCents,
  type ValuedLine,
  valueLines,
} from './receipt-lines.ts'
import { replacedReceipt } from './replacement.ts'

/**
 * Charging Receipts from Draft to Issue (spec sections 5.1 to 5.3 and 5.6,
 * ADR 0006). A Draft names its Transactions and nothing else: lines and
 * total are valued by the Cost Basis of its Assignment whenever it is shown.
 * Issue freezes them, with the Customer, the Operator and the Assignment's
 * vehicle and employer, and stores the PDF. A Charging Receipt has no Tax
 * Regime and no payment status. An issued Charging Receipt is corrected only
 * by its Withdrawal, which releases its Transactions and creates no document;
 * the Charging Receipt issued for its Assignment and period afterwards is its
 * replacement and says so.
 */

/**
 * Why a Draft cannot be issued: Operator name or address, Customer name or
 * the vehicle reference is missing, the Draft has a blocked line, or the
 * statutory Cost Basis has no value for the year (spec sections 5.2, 5.6).
 */
export type ReceiptIssueBlocker =
  | 'operatorName'
  | 'operatorAddress'
  | 'customerName'
  | 'vehicleReference'
  | 'blockedLine'
  | 'referenceValueMissing'

/** A statutory value a Draft needs and does not find: which one, and for which year. */
export type MissingStatutoryValue = {
  series: string
  name: StatutoryCostBasis['name']
  year: number
}

export type ChargingReceiptLineView = {
  transactionId: string
  startedAt: string
  endedAt: string | null
  stationName: string
  evseId: string | null
  evseNumber: number | null
  label: string
  meterStartWh: number | null
  meterStopWh: number | null
  /** kWh with 3 decimals; absent on a blocked line. */
  quantity: string | null
  /** Per kWh, with 4 decimals; absent with quantity only. */
  unitPrice: string | null
  /** Gross; absent with quantity only. */
  amountCents: number | null
  /** On a Draft: why this is a blocked line, which has no value. */
  blockedBy: LineBlock | null
}

/** What one Charging Receipt shows of another it replaces or is replaced by. */
export type NamedChargingReceipt = { id: string; number: string; issuedOn: Day }

export type ChargingReceiptView = {
  id: string
  /** An issued Charging Receipt is withdrawn once a User has withdrawn it. */
  state: 'draft' | 'issued' | 'withdrawn'
  number: string | null
  /** The Receipt Period. */
  period: Period
  issuedOn: Day | null
  issuedAt: string | null
  /** The name of the User who issued it. */
  issuedBy: string | null
  pdfSha256: string | null
  assignmentId: string
  customerId: string
  /** The document language of the Customer as of now on a Draft, as frozen on an issued one. */
  language: Language
  /** The Customer: as of now on a Draft, as frozen on an issued Charging Receipt. */
  customer: FrozenCustomer
  /** The Operator: as of now on a Draft, as frozen on an issued Charging Receipt. */
  operator: FrozenIssuer
  // Of the Assignment: as of now on a Draft, as frozen on an issued Charging Receipt.
  vehicleReference: string
  employerName: string
  employerAddress: string
  costBasis: FrozenCostBasis
  lines: ChargingReceiptLineView[]
  /** Per calendar month, where the Receipt Period covers several. */
  subtotals: MonthlySubtotal[]
  /** Absent with quantity only, which has no money total. */
  totalCents: number | null
  issueBlockedBy: ReceiptIssueBlocker[]
  /** With the blocker `referenceValueMissing`: what is missing. */
  missingReferenceValues: MissingStatutoryValue[]
  /** On a Draft: how many Unreceipted Transactions of its Assignment and period a refresh would pull in. */
  refreshable: number
  /** The Withdrawal of a withdrawn Charging Receipt: when, the name of the User, and why. */
  withdrawal: { at: string; by: string | null; reason: string } | null
  /**
   * On a replacement: the withdrawn Charging Receipt it replaces, without an
   * id once a Purge took that. On a Draft it is the one an Issue now would
   * name.
   */
  replaces: (Omit<NamedChargingReceipt, 'id'> & { id: string | null }) | null
  /** On a withdrawn Charging Receipt: the one issued in its place, where there is one. */
  replacedBy: NamedChargingReceipt | null
  /**
   * The Discrepancies of an issued document that have not ended: the open
   * ones and the acknowledged ones (spec section 5.9).
   */
  discrepancies: DiscrepancyView[]
}

type ReceiptRow = Omit<typeof chargingReceipts.$inferSelect, 'pdf'>
type AssignmentRow = typeof assignments.$inferSelect

/** Every column of a Charging Receipt but the PDF, which only the download reads. */
const { pdf: _pdf, ...withoutPdf } = getTableColumns(chargingReceipts)

async function receiptRow(db: Db, id: string, lock = false): Promise<ReceiptRow> {
  const query = db.select(withoutPdf).from(chargingReceipts).where(eq(chargingReceipts.id, id))
  const [receipt] = await (lock ? query.for('update') : query)
  return receipt ?? refuse('notFound')
}

/**
 * The withdrawn Charging Receipt a Draft replaces when it is issued now: one
 * for the same Assignment and Receipt Period that no issued Charging Receipt
 * has replaced yet.
 */
async function replacedBy(db: Db, draft: ReceiptRow): Promise<NamedChargingReceipt | undefined> {
  const replacement = alias(chargingReceipts, 'replacement')
  const withdrawn = await db
    .select({
      id: chargingReceipts.id,
      assignmentId: chargingReceipts.assignmentId,
      periodFrom: chargingReceipts.periodFrom,
      periodTo: chargingReceipts.periodTo,
      number: chargingReceipts.number,
      issuedOn: chargingReceipts.issuedOn,
      withdrawnAt: chargingReceipts.withdrawnAt,
      replacedBy: replacement.id,
    })
    .from(chargingReceipts)
    .leftJoin(replacement, eq(replacement.replacesChargingReceiptId, chargingReceipts.id))
    .where(
      and(
        eq(chargingReceipts.assignmentId, draft.assignmentId),
        isNotNull(chargingReceipts.withdrawnAt),
      ),
    )
  const replaced = replacedReceipt(
    { assignmentId: draft.assignmentId, period: { from: draft.periodFrom, to: draft.periodTo } },
    withdrawn.flatMap(({ periodFrom, periodTo, withdrawnAt, replacedBy: by, ...each }) =>
      withdrawnAt
        ? [
            {
              ...each,
              period: { from: periodFrom, to: periodTo },
              withdrawnAt,
              replaced: by !== null,
            },
          ]
        : [],
    ),
  )
  return replaced?.number && replaced.issuedOn
    ? { id: replaced.id, number: replaced.number, issuedOn: replaced.issuedOn }
    : undefined
}

/** A Charging Receipt as another one names it. */
async function namedReceipt(
  db: Db,
  where: ReturnType<typeof eq>,
): Promise<NamedChargingReceipt | null> {
  const [found] = await db
    .select({
      id: chargingReceipts.id,
      number: chargingReceipts.number,
      issuedOn: chargingReceipts.issuedOn,
    })
    .from(chargingReceipts)
    .where(where)
  return found?.number && found.issuedOn
    ? { id: found.id, number: found.number, issuedOn: found.issuedOn }
    : null
}

/** A purged Charging Receipt as its replacement still names it: by what its stub kept. */
async function purgedReceipt(db: Db, id: string) {
  const stub = await purgedDocument(db, id)
  return stub ? { id: null, ...stub } : null
}

/** The Stations of the lines in the order of the lines, each once. */
function stationsOf(lines: readonly FrozenReceiptStation[]): FrozenReceiptStation[] {
  const named = new Map<string, FrozenReceiptStation>()
  for (const { name, meteringStatement } of lines) {
    const station = { name, meteringStatement }
    const key = JSON.stringify(station)
    if (!named.has(key)) named.set(key, station)
  }
  return [...named.values()]
}

/** What the Cost Basis block states for a Receipt Period, as the Cost Basis is now. */
function costBasisOfPeriod(
  costBasis: CostBasis,
  period: Period,
  statutoryCostBases: readonly StatutoryCostBasis[],
  valuationOn: (costBasis: CostBasis, day: Day) => { unitPriceE4: number | null } | undefined,
): FrozenCostBasis {
  // One method per Receipt Period: a method changes only where a period ends.
  const method = methodOn(costBasis, period.from)
  const valueE4 = statutoryCostBases.some((each) => each.code === method)
    ? valuationOn(costBasis, period.from)?.unitPriceE4
    : undefined
  return {
    method,
    statutory:
      valueE4 === undefined || valueE4 === null ? null : { year: yearOf(period.from), valueE4 },
    householdPrices:
      method === 'householdSupplierPrice'
        ? householdPricesIn(period, costBasis.householdPrices).map(({ validFrom, priceE4 }) => ({
            validFrom,
            priceE4,
          }))
        : [],
  }
}

/** A Draft as it stands now: valued lines, total, parties and what blocks Issue. */
async function draftContent(db: Db, receipt: ReceiptRow, clock: Instance) {
  const [found] = await db
    .select({ assignment: assignments, customer: customers })
    .from(assignments)
    .innerJoin(customers, eq(customers.id, assignments.customerId))
    .where(eq(assignments.id, receipt.assignmentId))
  if (!found) throw new Error(`Charging Receipt ${receipt.id} has no Assignment`)
  const { assignment, customer } = found
  const sources = await db
    .select({
      lineId: chargingReceiptLines.id,
      transactionId: transactions.id,
      startedAt: transactions.startedAt,
      endedAt: transactions.endedAt,
      stationName: transactions.stationName,
      evseId: transactions.evseId,
      evseNumber: transactions.evseNumber,
      meteringStatement: stations.meteringStatement,
      meterStartWh: transactions.meterStartWh,
      meterStopWh: transactions.meterStopWh,
      citrineosTotalKwh: transactions.citrineosTotalKwh,
      released: releaseInForce,
      rawToken: transactions.rawToken,
      operatorLabel: authorizations.operatorLabel,
      citrineosName: authorizations.citrineosName,
      tokenValue: authorizations.tokenValue,
    })
    .from(chargingReceiptLines)
    .innerJoin(transactions, eq(transactions.id, chargingReceiptLines.transactionId))
    .leftJoin(authorizations, eq(authorizations.id, transactions.authorizationId))
    .leftJoin(stations, eq(stations.citrineosId, transactions.citrineosStationId))
    .where(eq(chargingReceiptLines.chargingReceiptId, receipt.id))
  const { jurisdiction, timeZone } = clock
  const costBases = await costBasisResolution(db, jurisdiction)
  const costBasis = costBases.costBasisOf(assignment)
  if (!costBasis) throw new Error(`Assignment ${assignment.id} has no Cost Basis`)
  const period = { from: receipt.periodFrom, to: receipt.periodTo }

  const lines = valueLines(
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
    // The Cost Basis as it is now values the start day.
    {
      valuationOf: (source) => costBases.valuationOn(costBasis, dayOf(source.startedAt, timeZone)),
    },
  )
  const valued = lines.flatMap((line) => (line.valued ? [{ ...line, valued: line.valued }] : []))
  const frozenCostBasis = costBasisOfPeriod(
    costBasis,
    period,
    jurisdiction.statutoryCostBases,
    costBases.valuationOn,
  )
  const statutory = jurisdiction.statutoryCostBases.find(
    (each) => each.code === frozenCostBasis.method,
  )
  // The years of the lines the statutory method has no value for: no other year stands in.
  const missingReferenceValues: MissingStatutoryValue[] = statutory
    ? [
        ...new Set(
          lines.flatMap((line) => {
            const startDay = dayOf(line.startedAt, timeZone)
            return costBases.valuationOn(costBasis, startDay) ? [] : [yearOf(startDay)]
          }),
        ),
      ]
        .sort()
        .map((year) => ({ series: statutory.values.key, name: statutory.name, year }))
    : []
  // Which values came from an Override: recorded at Issue, printed nowhere.
  const overridesUsed: OverrideUse[] = statutory
    ? [
        ...new Map(
          valued.flatMap(({ valued: { overrideId, unitPriceE4 } }) =>
            overrideId !== null && unitPriceE4 !== null
              ? [
                  [
                    overrideId,
                    { series: statutory.values.key, overrideId, value: unitPriceE4 },
                  ] as const,
                ]
              : [],
          ),
        ).values(),
      ]
    : []

  // A document issued now has the document language of its Customer.
  const language = customer.documentLanguage
  const { seller, logo } = await currentOperator(db, language)
  // A Charging Receipt names the Operator without tax identifiers and bank details.
  const { taxIdentifiers: _taxIdentifiers, bank: _bank, ...issuer } = seller
  const frozenCustomer: FrozenCustomer = {
    customerNumber: customer.customerNumber,
    name: customer.name,
    contactPerson: customer.contactPerson,
    street: customer.street,
    postalCode: customer.postalCode,
    city: customer.city,
    country: customer.country,
  }
  const issueBlockedBy: ReceiptIssueBlocker[] = [
    // Customer address and employer are optional.
    ...missingInvoiceFields(
      ['operatorName', 'operatorAddress', 'customerName'] as const,
      [],
      { ...issuer, taxIdentifiers: [] },
      frozenCustomer,
    ).flatMap((field) =>
      field === 'operatorName' || field === 'operatorAddress' || field === 'customerName'
        ? [field]
        : [],
    ),
    ...(assignment.vehicleReference.trim() === '' ? (['vehicleReference'] as const) : []),
    ...(lines.some((line) => !line.valued) ? (['blockedLine'] as const) : []),
    ...(missingReferenceValues.length > 0 ? (['referenceValueMissing'] as const) : []),
  ]
  return {
    assignment,
    customerId: customer.id,
    lines,
    // Of the lines a document prints: those that have a value.
    stations: stationsOf(valued.map((line) => ({ ...line, name: line.stationName }))),
    subtotals: monthlySubtotals(
      period,
      valued.map(({ startedAt, valued: { quantityWh, amountCents } }) => ({
        startedAt,
        quantityWh,
        amountCents,
      })),
      timeZone,
    ),
    totalCents: frozenCostBasis.method === 'quantityOnly' ? null : receiptTotalCents(lines),
    costBasis: frozenCostBasis,
    language,
    issuer,
    logo,
    customer: frozenCustomer,
    vehicleReference: assignment.vehicleReference,
    employerName: assignment.employerName,
    employerAddress: assignment.employerAddress,
    missingReferenceValues,
    overridesUsed,
    issueBlockedBy,
    replaces: (await replacedBy(db, receipt)) ?? null,
  }
}

type DraftContent = Awaited<ReturnType<typeof draftContent>>

const lineView = (line: ValuedLine): ChargingReceiptLineView => ({
  transactionId: line.transactionId,
  startedAt: line.startedAt.toISOString(),
  endedAt: line.endedAt?.toISOString() ?? null,
  stationName: line.stationName,
  evseId: line.evseId,
  evseNumber: line.evseNumber,
  label: line.label,
  meterStartWh: line.meterStartWh,
  meterStopWh: line.meterStopWh,
  quantity: line.valued ? formatKwh(line.valued.quantityWh) : null,
  unitPrice:
    line.valued && line.valued.unitPriceE4 !== null
      ? formatUnitPrice(line.valued.unitPriceE4)
      : null,
  amountCents: line.valued?.amountCents ?? null,
  blockedBy: line.valued ? null : lineBlockOf(line),
})

/** What the layout prints of a Draft: the lines that have a value. */
function documentOf(
  receipt: ReceiptRow,
  content: DraftContent,
  issue: { number: string; issuedOn: Day } | undefined,
  { timeZone, jurisdiction }: Instance,
): ChargingReceiptDocument {
  return {
    language: content.language,
    legal: chargingReceiptLegal(jurisdiction, content.language),
    number: issue?.number ?? null,
    issuedOn: issue?.issuedOn ?? null,
    period: { from: receipt.periodFrom, to: receipt.periodTo },
    timeZone,
    replaces: content.replaces,
    issuer: content.issuer,
    logo: content.logo,
    customer: content.customer,
    vehicleReference: content.vehicleReference,
    employerName: content.employerName,
    employerAddress: content.employerAddress,
    stations: content.stations,
    costBasis: content.costBasis,
    subtotals: content.subtotals,
    totalCents: content.totalCents,
    lines: content.lines.flatMap((line) =>
      line.valued && line.meterStartWh !== null && line.meterStopWh !== null
        ? [
            {
              startedAt: line.startedAt,
              endedAt: line.endedAt,
              stationName: line.stationName,
              evseId: line.evseId,
              evseNumber: line.evseNumber,
              label: line.label,
              meterStartWh: line.meterStartWh,
              meterStopWh: line.meterStopWh,
              quantityWh: line.valued.quantityWh,
              unitPriceE4: line.valued.unitPriceE4,
              amountCents: line.valued.amountCents,
            },
          ]
        : [],
    ),
  }
}

/**
 * The Unreceipted Transactions of a receipt-only Assignment whose start day
 * lies in a Receipt Period, in the order of their start times: what a new
 * Draft holds, and what a refresh pulls in. A Transaction that is held, has
 * no Cost Basis value or a quantity of zero, is dismissed, or is on a Draft
 * or an issued document is never among them.
 */
async function unreceiptedOf(db: Db, assignment: AssignmentRow, period: Period, clock: Instance) {
  // A day of the time zone lies within a day either side of the same day in UTC.
  const dayMs = 24 * 60 * 60 * 1000
  const earliest = new Date(new Date(`${period.from}T00:00:00Z`).getTime() - dayMs)
  const latest = new Date(new Date(`${period.to}T00:00:00Z`).getTime() + 2 * dayMs)
  const free = await db
    .select({ ...getTableColumns(transactions), released: releaseInForce })
    .from(transactions)
    .where(
      and(
        eq(transactions.authorizationId, assignment.authorizationId),
        gte(transactions.startedAt, earliest),
        lt(transactions.startedAt, latest),
        // On no other Draft and no issued Charging Receipt.
        notExists(
          db
            .select({ one: sql`1` })
            .from(chargingReceiptLines)
            .where(
              and(
                eq(chargingReceiptLines.transactionId, transactions.id),
                not(chargingReceiptLines.released),
              ),
            ),
        ),
        // On an Invoice or on a Charging Receipt, never both.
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
    .orderBy(asc(transactions.startedAt))
  const costBases = await costBasisResolution(db, clock.jurisdiction)
  const costBasis = costBases.costBasisOf(assignment)
  if (!costBasis) return []
  return free.filter((transaction) => {
    const startDay = dayOf(transaction.startedAt, clock.timeZone)
    if (startDay < period.from || startDay > period.to) return false
    // The periods of an Authorization never overlap: no Exemption covers a day the Assignment covers.
    if (!covers(assignment, startDay)) return false
    // Nothing is valued at 0 by omission.
    if (!costBases.valuationOn(costBasis, startDay)) return false
    return (billedQuantityWh(transaction) ?? 0) > 0
  })
}

/**
 * The Drafts a span of days gives a receipt-only Assignment: one per Receipt
 * Period of the span that has Unreceipted Transactions. Asked for those that
 * are `missing`, it leaves out a Receipt Period the Assignment has a Draft
 * for already.
 */
async function draftPlans(
  db: Db,
  assignment: AssignmentRow,
  span: Period,
  clock: Instance,
  missing: boolean,
) {
  const existing = missing
    ? await db
        .select({ from: chargingReceipts.periodFrom, to: chargingReceipts.periodTo })
        .from(chargingReceipts)
        .where(
          and(
            eq(chargingReceipts.assignmentId, assignment.id),
            eq(chargingReceipts.state, 'draft'),
          ),
        )
    : []
  const plans: { period: Period; transactions: Awaited<ReturnType<typeof unreceiptedOf>> }[] = []
  for (const period of receiptPeriods(
    span,
    clock.jurisdiction.chargingReceipt.lastDayOfReceiptPeriod,
  )) {
    if (existing.some((draft) => draft.from === period.from && draft.to === period.to)) continue
    const transactions = await unreceiptedOf(db, assignment, period, clock)
    if (transactions.length > 0) plans.push({ period, transactions })
  }
  return plans
}

export function chargingReceiptsOf(db: Database, clock: Instance) {
  const service = {
    /**
     * Creates the Drafts of a receipt-only Assignment for a span of days: one
     * per Receipt Period of the span that has Unreceipted Transactions, so two
     * where the span crosses a boundary the Jurisdiction sets (Germany: the
     * turn of a calendar year). Asked for those that are `missing`, it leaves
     * out a Draft there is already. Refuses when there are none at all, since
     * a Draft never exists without lines.
     */
    async createDrafts(
      assignmentId: string,
      span: Period,
      missing = false,
    ): Promise<{ ids: string[] }> {
      return db.transaction(async (tx) => {
        const [assignment] = await tx
          .select()
          .from(assignments)
          .where(eq(assignments.id, assignmentId))
        if (!assignment) return refuse('notFound')
        if (assignment.billingMode !== 'receiptOnly') return refuse('assignmentNotReceiptOnly')
        await refuseArchivedCustomer(tx, assignment.customerId)
        const ids: string[] = []
        for (const { period, transactions: chosen } of await draftPlans(
          tx,
          assignment,
          span,
          clock,
          missing,
        )) {
          const [draft] = await tx
            .insert(chargingReceipts)
            .values({
              assignmentId,
              periodFrom: period.from,
              periodTo: period.to,
              createdAt: clock.now(),
            })
            .returning({ id: chargingReceipts.id })
          if (!draft) throw new Error('the Draft was not written')
          await tx.insert(chargingReceiptLines).values(
            chosen.map((transaction) => ({
              chargingReceiptId: draft.id,
              transactionId: transaction.id,
            })),
          )
          ids.push(draft.id)
        }
        if (ids.length === 0) return refuse('noTransactionsForDraft')
        return { ids }
      })
    },

    /**
     * The Charging Receipt Drafts "Create Drafts for a period" would create
     * now: one per receipt-only Assignment with Unreceipted Transactions in
     * the period, two where the period crosses a boundary the Jurisdiction
     * sets, in the order of the Customer Numbers (spec section 7.1). An
     * Assignment that has the very Draft already gets no second one; the
     * refresh of that Draft pulls the Transactions in.
     */
    async draftsDue(
      period: Period,
    ): Promise<{ assignmentId: string; customerId: string; period: Period }[]> {
      const receiptOnly = await db
        .select({ assignment: assignments })
        .from(assignments)
        .innerJoin(customers, eq(customers.id, assignments.customerId))
        // Nothing is created for an Archived Customer (spec section 12.1).
        .where(and(eq(assignments.billingMode, 'receiptOnly'), isNull(customers.archivedAt)))
        .orderBy(asc(customers.customerNumber), asc(assignments.validFrom), asc(assignments.id))
      const due: { assignmentId: string; customerId: string; period: Period }[] = []
      for (const { assignment } of receiptOnly) {
        for (const plan of await draftPlans(db, assignment, period, clock, true)) {
          due.push({
            assignmentId: assignment.id,
            customerId: assignment.customerId,
            period: plan.period,
          })
        }
      }
      return due
    },

    /**
     * "Create Drafts for a period": the Drafts of every receipt-only
     * Assignment with Unreceipted Transactions in the period. An Assignment
     * whose Transactions another Draft took in the same moment gets none.
     */
    async createDraftsForPeriod(period: Period): Promise<{ created: number }> {
      let created = 0
      const due = await service.draftsDue(period)
      for (const assignmentId of new Set(due.map((draft) => draft.assignmentId))) {
        try {
          created += (await service.createDrafts(assignmentId, period, true)).ids.length
        } catch (error) {
          if (!(error instanceof TRPCError) && postgresErrorCode(error) !== '23505') throw error
        }
      }
      return { created }
    },

    /**
     * The Drafts of one Customer for a span of days: those of each of its
     * receipt-only Assignments with Unreceipted Transactions in the span. As
     * for one Assignment, a Draft there is already does not stand in the way
     * of one for Transactions that came since. An Assignment with none, or
     * whose Transactions another Draft took in the same moment, gets none.
     */
    async createDraftsOfCustomer(customerId: string, span: Period): Promise<{ ids: string[] }> {
      const receiptOnly = await db
        .select({ id: assignments.id })
        .from(assignments)
        .where(
          and(eq(assignments.customerId, customerId), eq(assignments.billingMode, 'receiptOnly')),
        )
        .orderBy(asc(assignments.validFrom), asc(assignments.id))
      const ids: string[] = []
      for (const assignment of receiptOnly) {
        try {
          ids.push(...(await service.createDrafts(assignment.id, span)).ids)
        } catch (error) {
          if (!isNoTransactionsForDraft(error)) throw error
        }
      }
      return { ids }
    },

    /**
     * "Issue all": issues every Draft without missing data, one after
     * another in the order of the Customer Numbers, each as its own Issue by
     * the User. A Draft with missing data, a blocked line included, is
     * skipped, and so is one that can no longer be issued when its turn comes.
     */
    async issueAll(user: SessionUser): Promise<{ issued: string[]; skipped: string[] }> {
      const rows = await db
        .select({ receipt: withoutPdf })
        .from(chargingReceipts)
        .innerJoin(assignments, eq(assignments.id, chargingReceipts.assignmentId))
        .innerJoin(customers, eq(customers.id, assignments.customerId))
        .where(eq(chargingReceipts.state, 'draft'))
        .orderBy(
          asc(customers.customerNumber),
          asc(chargingReceipts.periodFrom),
          asc(chargingReceipts.createdAt),
          asc(chargingReceipts.id),
        )
      const drafts: { id: string; issueBlockedBy: ReceiptIssueBlocker[] }[] = []
      for (const { receipt } of rows) {
        const { issueBlockedBy } = await draftContent(db, receipt, clock)
        drafts.push({ id: receipt.id, issueBlockedBy })
      }
      return issueCovered(
        drafts,
        (id) => service.issue(id, user),
        (error) => error instanceof TRPCError,
      )
    },

    /** A Draft valued as of now, or an issued Charging Receipt as frozen. */
    async get(id: string): Promise<ChargingReceiptView> {
      const receipt = await receiptRow(db, id)
      const base = {
        id: receipt.id,
        state: receipt.state,
        number: receipt.number,
        period: { from: receipt.periodFrom, to: receipt.periodTo },
        issuedOn: receipt.issuedOn,
        issuedAt: receipt.issuedAt?.toISOString() ?? null,
        pdfSha256: receipt.pdfSha256,
        assignmentId: receipt.assignmentId,
        discrepancies:
          receipt.state === 'draft' ? [] : await discrepanciesOf(db, { chargingReceiptId: id }),
      }
      if (receipt.state === 'draft') {
        const content = await draftContent(db, receipt, clock)
        return {
          ...base,
          issuedBy: null,
          customerId: content.customerId,
          language: content.language,
          customer: content.customer,
          operator: content.issuer,
          vehicleReference: content.vehicleReference,
          employerName: content.employerName,
          employerAddress: content.employerAddress,
          costBasis: content.costBasis,
          lines: content.lines.map(lineView),
          subtotals: content.subtotals,
          totalCents: content.totalCents,
          issueBlockedBy: content.issueBlockedBy,
          missingReferenceValues: content.missingReferenceValues,
          refreshable: (await unreceiptedOf(db, content.assignment, base.period, clock)).length,
          withdrawal: null,
          replaces: content.replaces,
          replacedBy: null,
        }
      }

      const frozen = await db
        .select()
        .from(chargingReceiptLines)
        .where(eq(chargingReceiptLines.chargingReceiptId, id))
        .orderBy(asc(chargingReceiptLines.position))
      const [assignment] = await db
        .select({ customerId: assignments.customerId })
        .from(assignments)
        .where(eq(assignments.id, receipt.assignmentId))
      const nameOf = async (userId: string | null) =>
        userId
          ? (
              await db
                .select({ displayName: users.displayName })
                .from(users)
                .where(eq(users.id, userId))
            )[0]?.displayName
          : undefined
      const { customer, issuer: operator, language, costBasis, timeZone } = receipt
      if (!assignment || !customer || !operator || !language || !costBasis || !timeZone)
        throw new Error(`issued Charging Receipt ${id} is incomplete`)
      return {
        ...base,
        state: receipt.withdrawnAt ? 'withdrawn' : 'issued',
        issuedBy: (await nameOf(receipt.issuedBy)) ?? null,
        customerId: assignment.customerId,
        language,
        customer,
        operator,
        vehicleReference: receipt.vehicleReference ?? '',
        employerName: receipt.employerName ?? '',
        employerAddress: receipt.employerAddress ?? '',
        costBasis,
        lines: frozen.map((line) => ({
          transactionId: line.transactionId,
          startedAt: line.startedAt?.toISOString() ?? '',
          endedAt: line.endedAt?.toISOString() ?? null,
          stationName: line.stationName ?? '',
          evseId: line.evseId,
          evseNumber: line.evseNumber,
          label: line.label ?? '',
          meterStartWh: line.meterStartWh,
          meterStopWh: line.meterStopWh,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          amountCents: line.amountCents,
          blockedBy: null,
        })),
        subtotals: monthlySubtotals(
          base.period,
          frozen.flatMap((line) =>
            line.startedAt && line.quantity !== null
              ? [
                  {
                    startedAt: line.startedAt,
                    quantityWh: Math.round(Number(line.quantity) * 1000),
                    amountCents: line.amountCents,
                  },
                ]
              : [],
          ),
          // The time zone that decided the days of the document.
          timeZone,
        ),
        totalCents: receipt.totalCents,
        issueBlockedBy: [],
        missingReferenceValues: [],
        refreshable: 0,
        withdrawal: receipt.withdrawnAt
          ? {
              at: receipt.withdrawnAt.toISOString(),
              by: (await nameOf(receipt.withdrawnBy)) ?? null,
              reason: receipt.withdrawalReason ?? '',
            }
          : null,
        replaces: receipt.replacesChargingReceiptId
          ? ((await namedReceipt(db, eq(chargingReceipts.id, receipt.replacesChargingReceiptId))) ??
            // A Purge may have taken it: its stub names it.
            (await purgedReceipt(db, receipt.replacesChargingReceiptId)))
          : null,
        replacedBy: receipt.withdrawnAt
          ? await namedReceipt(db, eq(chargingReceipts.replacesChargingReceiptId, id))
          : null,
      }
    },

    /** Drafts and issued Charging Receipts, the newest first, optionally of one Customer. */
    async list(
      filter: { customerId?: string; assignmentId?: string; ids?: string[]; drafts?: boolean } = {},
    ) {
      const rows = await db
        .select({
          receipt: withoutPdf,
          customer: customers,
          vehicleReference: assignments.vehicleReference,
        })
        .from(chargingReceipts)
        .innerJoin(assignments, eq(assignments.id, chargingReceipts.assignmentId))
        .innerJoin(customers, eq(customers.id, assignments.customerId))
        .where(
          and(
            filter.customerId ? eq(assignments.customerId, filter.customerId) : undefined,
            filter.assignmentId ? eq(assignments.id, filter.assignmentId) : undefined,
            filter.ids && inArray(chargingReceipts.id, filter.ids),
            filter.drafts ? eq(chargingReceipts.state, 'draft') : undefined,
          ),
        )
        .orderBy(desc(chargingReceipts.createdAt), desc(chargingReceipts.number))
      const open = (await openDiscrepancyCounts(db)).chargingReceipts
      return Promise.all(
        rows.map(async ({ receipt, customer, vehicleReference }) => {
          const draft =
            receipt.state === 'draft' ? await draftContent(db, receipt, clock) : undefined
          return {
            id: receipt.id,
            state: receipt.withdrawnAt ? ('withdrawn' as const) : receipt.state,
            number: receipt.number,
            period: { from: receipt.periodFrom, to: receipt.periodTo },
            issuedOn: receipt.issuedOn,
            /** The moment of Issue, which orders a list of issued documents. */
            issuedAt: receipt.issuedAt,
            assignmentId: receipt.assignmentId,
            customerId: customer.id,
            customerName: receipt.customer?.name ?? customer.name,
            customerNumber: customer.customerNumber,
            vehicleReference: receipt.vehicleReference ?? vehicleReference,
            /** Absent with quantity only, which has no money total. */
            totalCents: draft ? draft.totalCents : receipt.totalCents,
            issueBlocked: draft ? draft.issueBlockedBy.length > 0 : false,
            /** A Draft with a blocked line: it cannot be issued until the line is dealt with. */
            blockedLine: draft ? draft.lines.some((line) => !line.valued) : false,
            /** How many Discrepancies of the document are open: what its badge counts. */
            openDiscrepancies: open.get(receipt.id) ?? 0,
          }
        }),
      )
    },

    /** Deletes a Draft; its Transactions can be on another Draft afterwards. */
    async deleteDraft(id: string): Promise<void> {
      await db.transaction(async (tx) => {
        const receipt = await receiptRow(tx, id, true)
        if (receipt.state !== 'draft') refuse('notADraft')
        await tx.delete(chargingReceipts).where(eq(chargingReceipts.id, id))
      })
    },

    /**
     * Refreshes a Draft: pulls in the Unreceipted Transactions of its
     * Assignment and period, those that came after it was created and those
     * removed from it since, unless they are dismissed.
     */
    async refreshDraft(id: string): Promise<{ added: number }> {
      return db.transaction(async (tx) => {
        const unlocked = await receiptRow(tx, id)
        const [assignment] = await tx
          .select()
          .from(assignments)
          .where(eq(assignments.id, unlocked.assignmentId))
        if (!assignment) throw new Error(`Charging Receipt ${id} has no Assignment`)
        const period = { from: unlocked.periodFrom, to: unlocked.periodTo }
        // The Transactions it may take are held before the Draft is: a dismissal
        // under way is waited for here. One that turns up only afterwards is left
        // for the next refresh.
        const candidates = await unreceiptedOf(tx, assignment, period, clock)
        const held = await holdTransactions(
          tx,
          candidates.map((transaction) => transaction.id),
        )
        const receipt = await receiptRow(tx, id, true)
        if (receipt.state !== 'draft') refuse('notADraft')
        const found = (await unreceiptedOf(tx, assignment, period, clock)).filter((transaction) =>
          held.has(transaction.id),
        )
        if (found.length > 0) {
          await tx.insert(chargingReceiptLines).values(
            found.map((transaction) => ({
              chargingReceiptId: id,
              transactionId: transaction.id,
            })),
          )
        }
        return { added: found.length }
      })
    },

    /**
     * Removes a Transaction from a Draft by hand, a blocked line included; it
     * is whatever it is without the Draft again, an Unreceipted Transaction as
     * a rule. A Draft that loses its last line this way is deleted at once.
     */
    async removeLine(id: string, transactionId: string): Promise<{ draftDeleted: boolean }> {
      return db.transaction(async (tx) => {
        const receipt = await receiptRow(tx, id, true)
        if (receipt.state !== 'draft') refuse('notADraft')
        const removed = await tx
          .delete(chargingReceiptLines)
          .where(
            and(
              eq(chargingReceiptLines.chargingReceiptId, id),
              eq(chargingReceiptLines.transactionId, transactionId),
            ),
          )
          .returning({ id: chargingReceiptLines.id })
        if (removed.length === 0) refuse('notFound')
        const [left] = await tx
          .select({ id: chargingReceiptLines.id })
          .from(chargingReceiptLines)
          .where(eq(chargingReceiptLines.chargingReceiptId, id))
          .limit(1)
        if (left) return { draftDeleted: false }
        await tx.delete(chargingReceipts).where(eq(chargingReceipts.id, id))
        return { draftDeleted: true }
      })
    },

    /**
     * The preview of a Draft: the real rendering, made now and stored nowhere,
     * in the document language of the Customer as of now.
     */
    async previewPdf(id: string): Promise<{ language: Language; pdf: Buffer }> {
      const receipt = await receiptRow(db, id)
      if (receipt.state !== 'draft') refuse('notADraft')
      const content = await draftContent(db, receipt, clock)
      return {
        language: content.language,
        pdf: await renderChargingReceiptPdf(documentOf(receipt, content, undefined, clock)),
      }
    },

    /** The stored original of an issued Charging Receipt, withdrawn or not. */
    async storedPdf(
      id: string,
    ): Promise<{ number: string; language: Language; pdf: Buffer } | undefined> {
      const [stored] = await db
        .select({
          number: chargingReceipts.number,
          language: chargingReceipts.language,
          pdf: chargingReceipts.pdf,
        })
        .from(chargingReceipts)
        .where(and(eq(chargingReceipts.id, id), eq(chargingReceipts.state, 'issued')))
      return stored?.number && stored.language && stored.pdf
        ? { number: stored.number, language: stored.language, pdf: stored.pdf }
        : undefined
    },

    /**
     * Issue: the irreversible act of a User. It assigns the next number of the
     * Charging Receipt range, sets the document date to today, freezes lines,
     * Customer, the Operator's master data, the Assignment's vehicle and
     * employer, the Cost Basis block and the language, renders the PDF and
     * stores it with its SHA-256 hash, all or nothing: a refused Issue uses up
     * no number. Issued for the Assignment and period of a withdrawn Charging
     * Receipt it is the replacement of that one, names it and prints so.
     */
    async issue(id: string, user: SessionUser): Promise<{ number: string }> {
      return db.transaction(async (tx) => {
        // The copy of its Transactions does not change until the Issue is done:
        // a sync either came before, or compares with what is frozen here.
        await holdCopyForIssue(tx)
        // Nothing of the Assignment changes from here on, its Cost Basis and its
        // household prices included: a change that waited finds the Charging
        // Receipt issued. The Assignment is held before the Draft, as a change
        // to an Assignment holds them.
        const { assignmentId } = await receiptRow(tx, id)
        await tx
          .select({ id: assignments.id })
          .from(assignments)
          .where(eq(assignments.id, assignmentId))
          .for('no key update')
        const receipt = await receiptRow(tx, id, true)
        if (receipt.state !== 'draft') refuse('notADraft')
        const content = await draftContent(tx, receipt, clock)
        if (content.issueBlockedBy.length > 0) refuse('issueBlocked')

        const issuedAt = clock.now()
        const issuedOn = dayOf(issuedAt, clock.timeZone)
        const number = await assignNumber(tx, 'chargingReceipt', issuedOn)

        for (const [index, line] of content.lines.entries()) {
          if (!line.valued) throw new Error('a blocked line reached Issue')
          const { quantityWh, unitPriceE4, amountCents } = line.valued
          await tx
            .update(chargingReceiptLines)
            .set({
              position: index + 1,
              startedAt: line.startedAt,
              endedAt: line.endedAt,
              stationName: line.stationName,
              evseId: line.evseId,
              evseNumber: line.evseNumber,
              label: line.label,
              meterStartWh: line.meterStartWh,
              meterStopWh: line.meterStopWh,
              quantity: formatKwh(quantityWh),
              unitCode: UNIT_CODE,
              unitPrice: unitPriceE4 === null ? null : formatUnitPrice(unitPriceE4),
              amountCents,
            })
            .where(eq(chargingReceiptLines.id, line.lineId))
        }

        const pdf = await renderChargingReceiptPdf(
          documentOf(receipt, content, { number, issuedOn }, clock),
        )
        await tx
          .update(chargingReceipts)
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
            issuer: content.issuer,
            logoId: content.logo?.id ?? null,
            customer: content.customer,
            vehicleReference: content.vehicleReference,
            employerName: content.employerName,
            employerAddress: content.employerAddress,
            costBasis: content.costBasis,
            stations: content.stations,
            totalCents: content.totalCents,
            overridesUsed: content.overridesUsed,
            replacesChargingReceiptId: content.replaces?.id ?? null,
            pdf,
            pdfSha256: createHash('sha256').update(pdf).digest('hex'),
          })
          .where(eq(chargingReceipts.id, id))
        return { number }
      })
    },

    /**
     * Withdrawal: the act of a User, with a reason, and the only correction of
     * an issued Charging Receipt. It records the User and the time and
     * releases the Transactions, which are Unreceipted Transactions again.
     * It creates no document, no number and no negative lines; the withdrawn
     * Charging Receipt and its PDF stay as they were issued.
     */
    async withdraw(id: string, reason: string, user: SessionUser): Promise<void> {
      await db.transaction(async (tx) => {
        // A change of the Cost Basis method holds the Assignment: it finds the
        // Charging Receipt either withdrawn or not.
        const { assignmentId } = await receiptRow(tx, id)
        await tx
          .select({ id: assignments.id })
          .from(assignments)
          .where(eq(assignments.id, assignmentId))
          .for('no key update')
        const receipt = await receiptRow(tx, id, true)
        if (receipt.state !== 'issued') refuse('notAnIssuedChargingReceipt')
        if (receipt.withdrawnAt) refuse('chargingReceiptAlreadyWithdrawn')
        const withdrawnAt = clock.now()
        await tx
          .update(chargingReceipts)
          .set({ withdrawnAt, withdrawnBy: user.id, withdrawalReason: reason })
          .where(eq(chargingReceipts.id, id))
        // Its Discrepancies are closed with it (spec section 5.9).
        await endDiscrepanciesOf(tx, { chargingReceiptId: id }, withdrawnAt)
        await tx
          .update(chargingReceiptLines)
          .set({ released: true })
          .where(eq(chargingReceiptLines.chargingReceiptId, id))
      })
    },
  }
  return service
}

export type ChargingReceipts = ReturnType<typeof chargingReceiptsOf>
