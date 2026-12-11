import { de, type Messages } from './de.ts'
import { en } from './en.ts'

/**
 * One message catalogue per language, each complete, for the web UI. The
 * general texts of a document live with its layout. Legally fixed texts live with their Jurisdiction,
 * not here.
 */
export const languages = ['de', 'en'] as const
export type Language = (typeof languages)[number]

/** Shown when the browser asks for a language there is no catalogue for. */
export const fallbackLanguage: Language = 'en'

export const namespace = 'messages'

export const resources: Record<Language, { [namespace]: Messages }> = {
  de: { [namespace]: de },
  en: { [namespace]: en },
}

export type { Messages }

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: typeof namespace
    resources: { [namespace]: Messages }
  }
}
