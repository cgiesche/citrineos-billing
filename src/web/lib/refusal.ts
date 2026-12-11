import { useTranslation } from 'react-i18next'
import { type PeriodConflict, type Refusal, refusals } from '../../shared/refusals.ts'
import { usePeriodText } from './format.ts'
import { useCancellationInvoiceName } from './jurisdiction.ts'

/** The entry the API named when it refused a period for overlapping it. */
function conflictIn(error: unknown): PeriodConflict | undefined {
  const data = (error as { data?: { conflict?: PeriodConflict } } | null)?.data
  return data?.conflict ?? undefined
}

/** The text for a failed API call: the reason the API gave, where it gave one. */
export function useFailureText() {
  const { t } = useTranslation()
  const periodText = usePeriodText()
  const cancellationInvoice = useCancellationInvoiceName()
  return (error: unknown): string => {
    const message = error instanceof Error ? error.message : ''
    const conflict = conflictIn(error)
    if (message === ('periodOverlap' satisfies Refusal) && conflict) {
      // The overlap rule names the entry that is in the way.
      return t(`periodConflict.${conflict.kind}`, {
        customer: conflict.customerName ?? '',
        period: periodText(conflict),
      })
    }
    if ((refusals as readonly string[]).includes(message))
      return t(`refusals.${message as Refusal}`, { cancellationInvoice })
    // Refused input comes back as a list of what was wrong with which field.
    return message.startsWith('[') ? t('common.invalidInput') : t('common.failed')
  }
}
