import { useTranslation } from 'react-i18next'
import { Field } from '@/components/Field'
import { Input } from '@/components/ui/input'
import { useTyped } from '@/lib/debounced'

/** The search of a long list. It takes effect once the User pauses typing. */
export function SearchField({
  placeholder,
  value,
  onChange,
}: {
  /** What is searched. */
  placeholder: string
  value: string
  onChange: (search: string) => void
}) {
  const { t } = useTranslation()
  const [text, setText] = useTyped(value, onChange)
  return (
    <Field label={t('common.search')} className="w-full max-w-sm">
      {(id) => (
        <Input
          id={id}
          type="search"
          maxLength={200}
          placeholder={placeholder}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      )}
    </Field>
  )
}

/** A day that narrows a long list, or none. */
export function DayFilter({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: string
  min?: string
  max?: string
  onChange: (day: string) => void
}) {
  const [text, setText] = useTyped(value, onChange)
  return (
    <Field label={label}>
      {(id) => (
        <Input
          id={id}
          type="date"
          min={min || undefined}
          max={max || undefined}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      )}
    </Field>
  )
}
