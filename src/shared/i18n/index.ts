import { de, type Messages } from './de.ts'
import { en } from './en.ts'

/**
 * One message catalogue per language, shared by the web UI and, later,
 * documents and emails. Legally fixed texts live with their Jurisdiction,
 * not here.
 */
export const languages = ['de', 'en'] as const
export type Language = (typeof languages)[number]

/** Shown when the browser asks for a language there is no catalogue for. */
export const fallbackLanguage: Language = 'en'

export const namespace = 'messages'

/** The language every text exists in; the other falls back to it for a missing text. */
export const completeLanguage: Language = 'de'

export const resources: Record<Language, { [namespace]: typeof de | typeof en }> = {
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
