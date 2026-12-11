import { useTranslation } from 'react-i18next'
import { Field } from '@/components/Field'
import { Select } from '@/components/ui/input'
import type { BillingMode } from '../../shared/billing-mode.ts'

export type { BillingMode }

/** The choice of a Billing Mode: invoiced or receipt-only. */
export function BillingModeField({
  label,
  value,
  onChange,
  fixedAfterwards = false,
}: {
  label?: string
  value: BillingMode
  onChange: (next: BillingMode) => void
  /** On an Assignment: says that the choice cannot be changed later. */
  fixedAfterwards?: boolean
}) {
  const { t } = useTranslation()
  return (
    <Field
      label={label ?? t('assignments.billingMode')}
      hint={fixedAfterwards ? t('assignments.billingModeHint') : undefined}
    >
      {(id) => (
        <Select
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value as BillingMode)}
        >
          <option value="invoiced">{t('assignments.billingModes.invoiced')}</option>
          <option value="receiptOnly">{t('assignments.billingModes.receiptOnly')}</option>
        </Select>
      )}
    </Field>
  )
}
