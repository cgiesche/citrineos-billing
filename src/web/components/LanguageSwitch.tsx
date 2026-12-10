import { useTranslation } from 'react-i18next'
import { chooseLanguage } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { languages } from '../../shared/i18n/index.ts'

export function LanguageSwitch() {
  const { t, i18n } = useTranslation()
  return (
    <fieldset className="inline-flex rounded-md border p-0.5 text-xs">
      <legend className="sr-only">{t('language.label')}</legend>
      {languages.map((language) => (
        <button
          key={language}
          type="button"
          lang={language}
          title={t(`language.${language}`)}
          aria-pressed={i18n.resolvedLanguage === language}
          onClick={() => chooseLanguage(language)}
          className={cn(
            'rounded px-2 py-0.5 font-medium uppercase',
            i18n.resolvedLanguage === language
              ? 'bg-primary text-primary-foreground'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {language}
        </button>
      ))}
    </fieldset>
  )
}
