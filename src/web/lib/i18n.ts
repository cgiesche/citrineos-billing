import i18next from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'
import {
  completeLanguage,
  fallbackLanguage,
  languages,
  namespace,
  resources,
} from '../../shared/i18n/index.ts'

// The UI follows the browser language until the User picks one with the
// switch; the pick is remembered in this browser.
await i18next
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources,
    defaultNS: namespace,
    supportedLngs: languages,
    nonExplicitSupportedLngs: true,
    load: 'languageOnly',
    fallbackLng: [fallbackLanguage, completeLanguage],
    detection: { order: ['localStorage', 'navigator'], caches: [] },
    interpolation: { escapeValue: false },
  })

const followLanguage = (language: string) => {
  document.documentElement.lang = language
}
followLanguage(i18next.resolvedLanguage ?? fallbackLanguage)
i18next.on('languageChanged', followLanguage)

/** Switches the language and remembers the choice. */
export function chooseLanguage(language: (typeof languages)[number]) {
  localStorage.setItem('i18nextLng', language)
  return i18next.changeLanguage(language)
}
