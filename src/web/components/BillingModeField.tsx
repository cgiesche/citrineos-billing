import { useTranslation } from 'react-i18next'
import { Field } from '@/components/Field'
import { Select } from '@/components/ui/input'

/**
 * The choice of a Billing Mode. Only "invoiced" can be chosen until
 * receipt-only Assignments exist; the other one is shown and disabled.
 */
export function BillingModeField({
  label,
  value,
  onChange,
  fixedAfterwards = false,
}: {
  label?: string
  value: 'invoiced'
  onChange: (next: 'invoiced') => void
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
          onChange={(event) => onChange(event.target.value as 'invoiced')}
        >
          <option value="invoiced">{t('assignments.billingModes.invoiced')}</option>
          <option value="receiptOnly" disabled>
            {t('assignments.billingModes.receiptOnly')}
          </option>
        </Select>
      )}
    </Field>
  )
}
