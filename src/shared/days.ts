/**
 * Calendar days, as the server and the UI both write them. A day belongs to
 * the time zone of the instance: what "today" is never depends on where a
 * browser or a server stands.
 */

/** A calendar day as `YYYY-MM-DD`; days compare as text. */
export type Day = string

/** Whether a text is a calendar day that exists, written `YYYY-MM-DD`. */
export function isDay(text: string): boolean {
  // There is no year 0, and Postgres takes none.
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const date = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text
}

/** A format costs far more to make than to use, and a list asks for the day of every row. */
const dayFormats = new Map<string, Intl.DateTimeFormat>()

function dayFormat(timeZone: string): Intl.DateTimeFormat {
  const known = dayFormats.get(timeZone)
  if (known) return known
  const format = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  dayFormats.set(timeZone, format)
  return format
}

/** The calendar day an instant falls on in the instance's time zone. */
export function dayOf(instant: Date, timeZone: string): Day {
  const parts = dayFormat(timeZone).formatToParts(instant)
  const part = (type: string) => parts.find((p) => p.type === type)?.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

/** The day before a day. */
export function dayBefore(day: Day): Day {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() - 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)
}

/** The calendar year a day lies in. */
export const yearOf = (day: Day): number => Number(day.slice(0, 4))

/** The twelve months up to a day, which is the last of them. */
export function lastTwelveMonths(today: Day): { from: Day; to: Day } {
  const [year, month, day] = today.split('-').map(Number) as [number, number, number]
  // The year before a 29 February has none: its twelve months begin on 1 March.
  const sameDay = month === 2 && day === 29 ? 28 : day
  const from = new Date(Date.UTC(year - 1, month - 1, sameDay + 1))
  return { from: from.toISOString().slice(0, 10), to: today }
}
