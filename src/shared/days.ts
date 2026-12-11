/**
 * Calendar days, as the server and the UI both write them. A day belongs to
 * the time zone of the instance: what "today" is never depends on where a
 * browser or a server stands.
 */

/** A calendar day as `YYYY-MM-DD`; days compare as text. */
export type Day = string

/** Whether a text is a calendar day that exists, written `YYYY-MM-DD`. */
export function isDay(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false
  const date = new Date(`${text}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text
}

/** The calendar day an instant falls on in the instance's time zone. */
export function dayOf(instant: Date, timeZone: string): Day {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant)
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
