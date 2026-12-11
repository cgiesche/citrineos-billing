import type { InvoiceTotals } from './pricing.ts'

/**
 * What a Cancellation Invoice repeats of the Invoice it cancels with negated
 * amounts (spec section 5.5, ADR 0004). Only money changes its sign: what was
 * measured and the unit price stay as the original states them.
 */

/** The negative of an amount; 0 stays 0. */
const negated = (cents: number) => 0 - cents

/** A line of the original with its amount and its flat fee negated. */
export function negatedLine<L extends { flatFeeCents: number; amountCents: number }>(line: L): L {
  return {
    ...line,
    flatFeeCents: negated(line.flatFeeCents),
    amountCents: negated(line.amountCents),
  }
}

/** The totals of the original negated, each entry of the VAT breakdown on its own. */
export function negatedTotals(totals: InvoiceTotals): InvoiceTotals {
  return {
    grossCents: negated(totals.grossCents),
    vatCents: negated(totals.vatCents),
    netCents: negated(totals.netCents),
    vatBreakdown: totals.vatBreakdown.map((entry) => ({
      ...entry,
      grossCents: negated(entry.grossCents),
      vatCents: negated(entry.vatCents),
      netCents: negated(entry.netCents),
    })),
  }
}
