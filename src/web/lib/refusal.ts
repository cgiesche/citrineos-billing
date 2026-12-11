import { useTranslation } from 'react-i18next'
import { type Refusal, refusals } from '../../shared/refusals.ts'

/** The text for a failed API call: the reason the API gave, where it gave one. */
export function useFailureText() {
  const { t } = useTranslation()
  return (error: unknown): string => {
    const message = error instanceof Error ? error.message : ''
    if ((refusals as readonly string[]).includes(message))
      return t(`refusals.${message as Refusal}`)
    // Refused input comes back as a list of what was wrong with which field.
    return message.startsWith('[') ? t('common.invalidInput') : t('common.failed')
  }
}
