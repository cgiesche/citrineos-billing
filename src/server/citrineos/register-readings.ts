/**
 * The meter readings of an OCPP 2.0.1 Transaction (spec section 3.3, UA-2).
 * Such a Transaction has no start and no stop record: its readings are the
 * first and the last energy register value among its meter values.
 *
 * Whatever leaves a reading in doubt leaves it missing, which makes the
 * Transaction a Held Transaction: nothing is guessed, rounded or skipped.
 */

/** One row of CitrineOS's `MeterValues`: the Station's time and the values it sent with it. */
export type MeterValue = {
  timestamp: Date | null
  /** A list of OCPP 2.0.1 `SampledValueType`, as CitrineOS stores it. */
  sampledValue: unknown
}

export type RegisterReadings = { meterStartWh: number | null; meterStopWh: number | null }

const ENERGY_REGISTER = 'Energy.Active.Import.Register'

/** The factor to Wh of the units OCPP 2.0.1 names for energy. */
const WH_PER_UNIT: Record<string, number> = { Wh: 1, kWh: 1000 }

/** How far a converted value may lie from a whole Wh and still be floating-point noise. */
const NOISE_WH = 1e-6

/**
 * The start and end readings in whole Wh: the energy register value of the
 * earliest and of the latest moment the Station reported one, whatever order
 * the meter values come in and whatever context the Station gave them. A
 * reading is missing when its value is not a whole, non-negative number of
 * Wh, or when the Station reported two different values for that moment. Both
 * are missing when the register values do not span two moments, or when one
 * of them cannot be placed in time.
 */
export function registerReadings(meterValues: MeterValue[]): RegisterReadings {
  const none = { meterStartWh: null, meterStopWh: null }
  /** The register values by moment; `null` stands for a value that could not be read. */
  const byMoment = new Map<number, Set<number | null>>()

  for (const { timestamp, sampledValue } of meterValues) {
    // A message whose values cannot be read may have held a register value.
    if (!Array.isArray(sampledValue)) return none
    for (const sampled of sampledValue) {
      if (!isEnergyRegister(sampled)) continue
      if (timestamp === null || Number.isNaN(timestamp.getTime())) return none
      const moment = timestamp.getTime()
      byMoment.set(moment, (byMoment.get(moment) ?? new Set()).add(wholeWhOf(sampled)))
    }
  }

  const moments = [...byMoment.keys()].sort((a, b) => a - b)
  if (moments.length < 2) return none
  const readingAt = (moment: number | undefined) => {
    const values = [...(byMoment.get(moment ?? Number.NaN) ?? [])]
    return values.length === 1 ? (values[0] ?? null) : null
  }
  return { meterStartWh: readingAt(moments[0]), meterStopWh: readingAt(moments.at(-1)) }
}

type Sampled = Record<string, unknown>

/**
 * Whether a sampled value is the Station's energy register. OCPP 2.0.1 says
 * what an absent field means: the measurand is the energy register and the
 * location is the outlet. A value of one phase or of another place than the
 * outlet is not the register the Transaction is billed by.
 */
function isEnergyRegister(sampled: unknown): sampled is Sampled {
  if (typeof sampled !== 'object' || sampled === null) return false
  const { measurand, phase, location } = sampled as Sampled
  return (
    (measurand == null || measurand === ENERGY_REGISTER) &&
    phase == null &&
    (location == null || location === 'Outlet')
  )
}

/** The value in whole Wh; nothing when it is not a whole, non-negative number of Wh. */
function wholeWhOf(sampled: Sampled): number | null {
  const { value, unitOfMeasure } = sampled
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  const { unit, multiplier } =
    typeof unitOfMeasure === 'object' && unitOfMeasure !== null ? (unitOfMeasure as Sampled) : {}
  // OCPP 2.0.1: without a unit an energy value is in Wh, without a multiplier it counts as it is.
  const factor = unit == null ? 1 : typeof unit === 'string' ? WH_PER_UNIT[unit] : undefined
  if (factor === undefined) return null
  if (multiplier != null && !Number.isInteger(multiplier)) return null
  const wh = value * 10 ** ((multiplier as number | null | undefined) ?? 0) * factor
  const whole = Math.round(wh)
  if (Math.abs(wh - whole) > NOISE_WH || whole < 0 || !Number.isSafeInteger(whole)) return null
  return whole
}
