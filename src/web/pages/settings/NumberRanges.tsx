import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DataTable } from '@/components/DataTable'
import { FormDialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useToday } from '@/lib/format'
import { useCancellationInvoiceName } from '@/lib/jurisdiction'
import { yearOf } from '../../../shared/days.ts'

type NumberRange = {
  range: 'invoice' | 'chargingReceipt'
  prefix: string
  withYear: boolean
  counterDigits: number
  nextCounter: number
  nextNumber: string
}

/** The two number ranges with the number each gives next. */
export function NumberRanges() {
  const { t } = useTranslation()
  const cancellationInvoice = useCancellationInvoiceName()
  const ranges = useQuery(api.numberRanges.list.queryOptions())
  const [changing, setChanging] = useState<NumberRange>()
  const nameOf = ({ range }: NumberRange) => t(`settings.ranges.${range}`, { cancellationInvoice })
  return (
    <>
      <DataTable
        title={t('settings.numberRanges')}
        intro={t('settings.numberRangesIntro')}
        query={ranges}
        columns={[
          { label: t('settings.rangeOf') },
          { label: t('settings.prefix') },
          { label: t('settings.withYear') },
          { label: t('settings.counterDigits'), align: 'right' },
          { label: t('settings.nextNumber') },
        ]}
        rows={(ranges.data ?? []).map((range) => ({
          key: range.range,
          cells: [
            <span key="name" className="font-medium">
              {nameOf(range)}
            </span>,
            range.prefix || '–',
            range.withYear ? t('common.yes') : t('common.no'),
            range.counterDigits,
            <span key="next" className="font-semibold tabular-nums">
              {range.nextNumber}
            </span>,
          ],
          menu: {
            of: nameOf(range),
            items: [{ label: t('settings.changeRange'), onSelect: () => setChanging(range) }],
          },
        }))}
        empty={t('common.none')}
      />
      {changing && (
        <NumberRangeDialog
          title={`${t('settings.changeRange')}: ${nameOf(changing)}`}
          initial={changing}
          onClose={() => setChanging(undefined)}
        />
      )}
    </>
  )
}

/** A number as the server will write it: prefix, year and counter, joined by hyphens. */
const exampleNumber = (range: NumberRange, year: string) =>
  [
    ...(range.prefix.trim() === '' ? [] : [range.prefix.trim()]),
    ...(range.withYear ? [year] : []),
    String(range.nextCounter).padStart(range.counterDigits, '0'),
  ].join('-')

function NumberRangeDialog({
  title,
  initial,
  onClose,
}: {
  title: string
  initial: NumberRange
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [range, setRange] = useState(initial)
  const save = useMutation(api.numberRanges.save.mutationOptions({ onSuccess: onClose }))
  // The year of today in the time zone of the instance, as a document issued now would carry it.
  const year = String(yearOf(useToday()))
  const whole = (value: string, least: number) =>
    Math.max(least, Math.trunc(Number(value)) || least)
  return (
    <FormDialog
      title={title}
      submitLabel={t('settings.saveRange')}
      pending={save.isPending}
      error={save.error}
      onClose={onClose}
      onSubmit={() => {
        const { nextNumber: _nextNumber, ...input } = range
        save.mutate(input)
      }}
    >
      <Field label={t('settings.prefix')}>
        {(id) => (
          <Input
            id={id}
            maxLength={20}
            value={range.prefix}
            onChange={(event) => setRange({ ...range, prefix: event.target.value })}
          />
        )}
      </Field>
      <Field label={t('settings.counterDigits')}>
        {(id) => (
          <Input
            id={id}
            type="number"
            inputMode="numeric"
            min={1}
            max={10}
            value={range.counterDigits}
            onChange={(event) =>
              setRange({ ...range, counterDigits: Math.min(10, whole(event.target.value, 1)) })
            }
          />
        )}
      </Field>
      <Field label={t('settings.nextCounter')} hint={t('settings.nextCounterHint')}>
        {(id) => (
          <Input
            id={id}
            type="number"
            inputMode="numeric"
            min={1}
            value={range.nextCounter}
            onChange={(event) => setRange({ ...range, nextCounter: whole(event.target.value, 1) })}
          />
        )}
      </Field>
      <label className="flex items-center gap-2 self-center text-sm font-medium">
        <input
          type="checkbox"
          className="size-4"
          checked={range.withYear}
          onChange={(event) => setRange({ ...range, withYear: event.target.checked })}
        />
        {t('settings.withYear')}
      </label>
      <p className="text-sm sm:col-span-2" aria-live="polite">
        {t('settings.nextNumberAfterSave')}{' '}
        <strong className="tabular-nums">{exampleNumber(range, year)}</strong>
      </p>
    </FormDialog>
  )
}
