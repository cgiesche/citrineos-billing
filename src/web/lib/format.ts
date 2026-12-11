import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from './api.ts'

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
  // The one currency of the instance: the Jurisdiction's.
  const currency = session?.jurisdiction.currency ?? 'EUR'
  return useMemo(() => {
    const money = new Intl.NumberFormat(language, { style: 'currency', currency })
    const price = new Intl.NumberFormat(language, {
      style: 'currency',
      currency,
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
  }, [language, timeZone, currency])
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

/** The previous calendar month: the default Billing Period. */
export function previousMonth(today = new Date()) {
  const iso = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  return {
    from: iso(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
    to: iso(new Date(today.getFullYear(), today.getMonth(), 0)),
  }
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
