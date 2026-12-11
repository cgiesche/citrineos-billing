import type { Period } from '../billing/rules.ts'
import type { RegimeSpan } from '../billing/tax.ts'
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

/** The plan that is what a Draft holds: the same period and the same Price Kind. */
export function planOf<T>(
  plans: readonly DraftPlan<T>[],
  draft: { period: Period; priceKind: PriceKind | null },
): DraftPlan<T> | undefined {
  return plans.find(
    (plan) =>
      plan.period.from === draft.period.from &&
      plan.period.to === draft.period.to &&
      plan.priceKind === draft.priceKind,
  )
}
