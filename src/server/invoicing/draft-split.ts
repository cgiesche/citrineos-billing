import type { Day, Period } from '../billing/rules.ts'
import { type RegimeSpan, regimeSpanOn, type TaxRules } from '../billing/tax.ts'
import type { TaxRegime } from '../jurisdiction/jurisdiction.ts'
import type { PriceKind } from './pricing.ts'

/**
 * Which Drafts the Uninvoiced Transactions of one Customer and one requested
 * period make (spec sections 5.4 and 7.1): an Invoice lies within one Tax
 * Regime and, where that regime has VAT, within one Price Kind.
 */

/** A Draft to be: its Billing Period, what it lies within, and its Transactions. */
export type DraftPlan<T> = {
  /** The requested period cut to the days the Tax Regime was in force. */
  period: Period
  taxRegime: string
  /** Absent under a Tax Regime without VAT, where the Price Kind has no effect. */
  priceKind: PriceKind | null
  transactions: T[]
}

/**
 * The requested period cut to the days a Tax Regime was in force: from the
 * requested start, or the switch day if that is later, to the requested end,
 * or the day before the next switch if that is earlier. A Transaction that
 * starts in the requested period can end under a regime that begins only
 * after it: then the period is the switch day alone.
 */
export function periodWithin(requested: Period, span: RegimeSpan): Period {
  const from = span.from !== null && span.from > requested.from ? span.from : requested.from
  const to = span.to !== null && span.to < requested.to ? span.to : requested.to
  return from <= to ? { from, to } : { from, to: from }
}

/**
 * One Draft per Tax Regime the Transactions fall under, and under a regime
 * with VAT one per Price Kind: the earlier period first, gross before net.
 * The end day of a Transaction decides its regime, its Tariff as it resolves
 * now its Price Kind.
 */
export function draftPlans<T>(
  transactions: readonly T[],
  facts: {
    /** The period the User asked for: start days within it are what is picked up. */
    requested: Period
    /** The span of the Tax Regime the Transaction ended under. */
    regimeSpanOf: (transaction: T) => RegimeSpan
    priceKindOf: (transaction: T) => PriceKind
  },
): DraftPlan<T>[] {
  const plans = new Map<string, DraftPlan<T>>()
  for (const transaction of transactions) {
    const span = facts.regimeSpanOf(transaction)
    const period = periodWithin(facts.requested, span)
    const priceKind = span.regime.chargesVat ? facts.priceKindOf(transaction) : null
    const key = `${period.from} ${period.to} ${priceKind}`
    const plan = plans.get(key) ?? {
      period,
      taxRegime: span.regime.code,
      priceKind,
      transactions: [],
    }
    plan.transactions.push(transaction)
    plans.set(key, plan)
  }
  const order = (plan: DraftPlan<T>) => `${plan.period.from} ${plan.priceKind === 'net' ? 1 : 0}`
  return [...plans.values()].sort((a, b) => order(a).localeCompare(order(b)))
}

/**
 * What tells a Draft from the other Drafts: its Customer, the period it was
 * requested for, its Billing Period and its Price Kind.
 */
export type DraftKey = {
  customerId: string
  requested: Period
  period: Period
  priceKind: PriceKind | null
}

/**
 * Whether a Draft there is and a Draft to be are the same one: then the
 * Transactions of the second belong on the first, whose refresh pulls them in.
 */
export function sameDraft(a: DraftKey, b: DraftKey): boolean {
  const samePeriod = (one: Period, other: Period) => one.from === other.from && one.to === other.to
  return (
    a.customerId === b.customerId &&
    samePeriod(a.requested, b.requested) &&
    samePeriod(a.period, b.period) &&
    a.priceKind === b.priceKind
  )
}

/** The Price Kind as shown: there is none under a Tax Regime without VAT. */
export const priceKindUnder = (regime: TaxRegime, priceKind: PriceKind | null): PriceKind | null =>
  regime.chargesVat ? priceKind : null

/** What a stored Draft says of itself. */
type DraftColumns = {
  customerId: string
  periodFrom: Day
  periodTo: Day
  /** Absent where the Billing Period is the requested period. */
  requestedFrom: Day | null
  requestedTo: Day | null
  priceKind: PriceKind | null
}

/**
 * What tells a Draft from the other Drafts of its Customer: the period it
 * was requested for, its Billing Period and, where the Tax Regime of that
 * period has VAT, its Price Kind.
 */
export function draftKeyOf(invoice: DraftColumns, tax: TaxRules): DraftKey {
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
