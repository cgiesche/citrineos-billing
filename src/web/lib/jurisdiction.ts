import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import type { Language } from '../../shared/i18n/index.ts'
import { api } from './api.ts'

/** The language of the User: the one the UI is shown in. */
export function useLanguage(): Language {
  const { i18n } = useTranslation()
  return i18n.resolvedLanguage === 'de' ? 'de' : 'en'
}

/**
 * The name the Jurisdiction gives the correction document of an Invoice, in
 * the language of the User: "Stornorechnung" in Germany. The message
 * catalogues do not hold it; a text that names the document takes it as
 * `cancellationInvoice`.
 */
export function useCancellationInvoiceName(): string {
  const language = useLanguage()
  // The shell has loaded the session before any page shows.
  const session = useQuery(api.session.me.queryOptions()).data
  return session?.jurisdiction.cancellationInvoice.title[language] ?? ''
}
