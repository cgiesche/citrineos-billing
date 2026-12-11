import { useTranslation } from 'react-i18next'
import { Field } from '@/components/Field'
import { Input } from '@/components/ui/input'

export type Address = { street: string; postalCode: string; city: string; country: string }

/** The four parts of a postal address, for the Customer and the Operator alike. */
export function AddressFields<T extends Address>({
  value,
  onChange,
}: {
  value: T
  onChange: (next: T) => void
}) {
  const { t } = useTranslation()
  const input = (part: keyof Address, autoComplete: string) => (id: string) => (
    <Input
      id={id}
      autoComplete={autoComplete}
      value={value[part]}
      onChange={(event) => onChange({ ...value, [part]: event.target.value })}
    />
  )
  return (
    <>
      <Field label={t('address.street')} className="sm:col-span-2">
        {input('street', 'street-address')}
      </Field>
      <Field label={t('address.postalCode')}>{input('postalCode', 'postal-code')}</Field>
      <Field label={t('address.city')}>{input('city', 'address-level2')}</Field>
      <Field label={t('address.country')}>{input('country', 'country')}</Field>
    </>
  )
}
