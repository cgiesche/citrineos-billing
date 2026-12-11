import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { type Day, dayOf } from '../../shared/days.ts'
import { exportPresets } from '../../shared/export-spans.ts'
import { api } from './api.ts'
import { formatters } from './formatters.ts'

/**
 * How the UI writes days, times, quantities and money: through `Intl`, in the
 * language of the User. Times are shown in the time zone of the instance, as
 * on the documents, wherever the browser is.
 */
export function useFormat() {
  const { i18n } = useTranslation()
  const language = i18n.resolvedLanguage
  // The shell has loaded the session before any page shows.
  const session = useQuery(api.session.me.queryOptions()).data
  const timeZone = session?.timeZone
  // The one currency of the instance: the Jurisdiction's. Without it, money has no unit.
  const currency = session?.jurisdiction.currency
  return useMemo(() => formatters({ language, timeZone, currency }), [language, timeZone, currency])
}

/** How the UI writes the period of an Assignment or an Exemption: first to last day, or open-ended. */
export function usePeriodText() {
  const { t } = useTranslation()
  const format = useFormat()
  return (period: { validFrom: string; validTo: string | null }) =>
    `${format.day(period.validFrom)} – ${
      period.validTo ? format.day(period.validTo) : t('common.openEnded')
    }`
}

/**
 * Today in the time zone of the instance, as the server and the documents
 * count it, wherever the browser is.
 */
export function useToday(): Day {
  // The shell has loaded the session before any page shows.
  const timeZone = useQuery(api.session.me.queryOptions()).data?.timeZone
  return dayOf(new Date(), timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone)
}

/** The calendar month before today: the default Billing Period and Receipt Period. */
export function usePreviousMonth(): { from: Day; to: Day } {
  return exportPresets(useToday()).previousMonth
}

/**
 * An amount a User typed, with a decimal comma or point and at most 2
 * decimals, in whole cents; nothing when it is not such an amount. Empty is 0.
 */
export function parseCents(text: string): number | undefined {
  const match = /^(\d{0,6})(?:[.,](\d{1,2}))?$/.exec(text.trim())
  if (!match) return undefined
  return Number(match[1] || '0') * 100 + Number((match[2] ?? '').padEnd(2, '0'))
}

/** Whole cents as a User would type them, e.g. `1.50`; empty for 0. */
export function centsAsInput(cents: number): string {
  return cents === 0 ? '' : (cents / 100).toFixed(2)
}
