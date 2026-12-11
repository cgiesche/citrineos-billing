/**
 * How the UI writes days, times, quantities and money: through `Intl`, in one
 * language. Times are written in the time zone of the instance, as on the
 * documents, wherever the browser is.
 */
export function formatters({
  language,
  timeZone,
  currency,
}: {
  language: string | undefined
  timeZone: string | undefined
  /** ISO 4217; while it is not known, money is written as a bare number. */
  currency: string | undefined
}) {
  const unit = currency === undefined ? {} : ({ style: 'currency', currency } as const)
  const money = new Intl.NumberFormat(language, { ...unit, minimumFractionDigits: 2 })
  const price = new Intl.NumberFormat(language, {
    ...unit,
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  })
  const kwh = new Intl.NumberFormat(language, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  })
  const percent = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 2 })
  const day = new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' })
  const time = new Intl.DateTimeFormat(language, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  })
  return {
    money: (cents: number) => money.format(cents / 100),
    /** A unit price as the API sends it: a decimal number as text. */
    price: (decimal: string) => price.format(Number(decimal)),
    /** A quantity in kWh as the API sends it: a decimal number as text. */
    kwh: (decimal: string) => kwh.format(Number(decimal)),
    /** A meter reading in Wh, shown in kWh. */
    reading: (wh: number) => kwh.format(wh / 1000),
    rate: (basisPoints: number) => percent.format(basisPoints / 10_000),
    /** A calendar day `YYYY-MM-DD`. */
    day: (value: string) => day.format(new Date(`${value}T00:00:00Z`)),
    time: (instant: string) => time.format(new Date(instant)),
  }
}
