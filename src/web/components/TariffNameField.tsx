import { useTranslation } from 'react-i18next'
import { Field } from '@/components/Field'
import { Input } from '@/components/ui/input'

/** The name of a Tariff, which is printed nowhere. */
export function TariffNameField({
  value,
  onChange,
}: {
  value: string
  onChange: (name: string) => void
}) {
  const { t } = useTranslation()
  return (
    <Field label={t('tariffs.name')} hint={t('tariffs.nameHint')}>
      {(id) => (
        <Input
          id={id}
          required
          maxLength={200}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  )
}
