import { Field } from '@/components/Field'
import { Input } from '@/components/ui/input'

/** The two date fields of a period: its first day and its last, which may be left open where the period can be. */
export function PeriodFields({
  fromLabel,
  toLabel,
  fromHint,
  from,
  to,
  openEnded = false,
  earliestEnd,
  onChange,
}: {
  fromLabel: string
  toLabel: string
  fromHint?: string
  from: string
  to: string
  /** The period may go without a last day. */
  openEnded?: boolean
  /** The day it cannot end before, where that is later than its first. */
  earliestEnd?: string | null
  onChange: (period: { from: string; to: string }) => void
}) {
  return (
    <>
      <Field label={fromLabel} hint={fromHint}>
        {(id) => (
          <Input
            id={id}
            type="date"
            required
            value={from}
            onChange={(event) => onChange({ from: event.target.value, to })}
          />
        )}
      </Field>
      <Field label={toLabel}>
        {(id) => (
          <Input
            id={id}
            type="date"
            required={!openEnded}
            value={to}
            min={earliestEnd || from || undefined}
            onChange={(event) => onChange({ from, to: event.target.value })}
          />
        )}
      </Field>
    </>
  )
}
