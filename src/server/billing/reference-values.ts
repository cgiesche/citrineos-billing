import type { ReferenceValueSeries } from '../jurisdiction/jurisdiction.ts'
import type { Day } from './rules.ts'

/**
 * Reference Values and Overrides (spec section 13.5): which value holds on a
 * day. An Override is dated the way its series is: from a day on, until a
 * later Override begins, or for one calendar year.
 */

/** An Override the Operator has not removed. */
export type Override = { id: string; series: string; validFrom: Day; value: number }

/** A value in force, and the Override it came from where it is not the shipped one. */
export type ReferenceValue = { value: number; overrideId: string | null }

/** The latest of the dated values that begins on the day or before it and reaches it. */
function inForce<V extends { validFrom: Day }>(
  series: ReferenceValueSeries,
  values: readonly V[],
  day: Day,
): V | undefined {
  let found: V | undefined
  for (const value of values) {
    if (value.validFrom > day) continue
    // A value of a calendar year ends with its year.
    if (series.dating === 'calendarYear' && value.validFrom.slice(0, 4) !== day.slice(0, 4))
      continue
    if (!found || value.validFrom > found.validFrom) found = value
  }
  return found
}

/**
 * The value of a series on a day: the Override that covers the day, otherwise
 * the shipped value, otherwise none. An Override wins for as long as it
 * exists, whatever a release ships.
 */
export function referenceValueOn(
  series: ReferenceValueSeries,
  overrides: readonly Override[],
  day: Day,
): ReferenceValue | undefined {
  const override = inForce(
    series,
    overrides.filter((each) => each.series === series.key),
    day,
  )
  if (override) return { value: override.value, overrideId: override.id }
  const shipped = inForce(series, series.shipped, day)
  return shipped && { value: shipped.value, overrideId: null }
}

/**
 * What the release ships for the days an Override covers, to be shown beside
 * it: the shipped value on its first day, absent where it fills in a missing
 * one, and every shipped value that begins while it holds. `differs` says
 * whether any of them is not the value of the Override.
 */
export function shippedBeside(
  series: ReferenceValueSeries,
  override: Override,
  overrides: readonly Override[],
): { shipped: { validFrom: Day; value: number | null }[]; differs: boolean } {
  const first = {
    validFrom: override.validFrom,
    value: inForce(series, series.shipped, override.validFrom)?.value ?? null,
  }
  let later: { validFrom: Day; value: number }[] = []
  if (series.dating === 'fromDay') {
    const nextOverride = overrides
      .filter((each) => each.series === series.key && each.validFrom > override.validFrom)
      .map((each) => each.validFrom)
      .sort()[0]
    later = series.shipped
      .filter(
        ({ validFrom }) =>
          validFrom > override.validFrom &&
          (nextOverride === undefined || validFrom < nextOverride),
      )
      .sort((a, b) => a.validFrom.localeCompare(b.validFrom))
  }
  const shipped = [first, ...later]
  return { shipped, differs: shipped.some(({ value }) => value !== override.value) }
}
