import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge } from '@/components/Badge'
import { Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { DialogText, FormDialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { useDeletion } from '@/components/useDeletion'
import { api } from '@/lib/api'
import { useFormat, useToday } from '@/lib/format'
import { useLanguage } from '@/lib/jurisdiction'
import type { Language } from '../../../shared/i18n/index.ts'

/** What decides the tax of a line: the Tax Regime by date, and the Reference Values with their Overrides. */
export function Tax() {
  return (
    <>
      <TaxRegimes />
      <ReferenceValues />
    </>
  )
}

type InEveryLanguage = Record<Language, string>

/** The name the Jurisdiction gives something, in the language of the User. */
function useLegalName() {
  const language = useLanguage()
  return (name: InEveryLanguage) => name[language]
}

/** The warning of spec section 14.3: a changed VAT rate or Tax Regime leaves entered prices as they are. */
function PriceWarning() {
  const { t } = useTranslation()
  return (
    <>
      {t('settings.taxRegime.priceWarning')}{' '}
      <Link to="/tariffs" className="underline">
        {t('settings.taxRegime.tariffs')}
      </Link>
    </>
  )
}

type Regime = { code: string; name: InEveryLanguage; chargesVat: boolean }

/** The Tax Regime as a dated setting: the one from the start, and the Operator's choices. */
function TaxRegimes() {
  const { t } = useTranslation()
  const format = useFormat()
  const legalName = useLegalName()
  const today = useToday()
  const taxRegime = useQuery(api.taxRegime.get.queryOptions())
  const remove = useMutation(api.taxRegime.remove.mutationOptions())
  const deletion = useDeletion()
  const [setting, setSetting] = useState(false)
  const data = taxRegime.data
  const nameOf = (regime: Regime) =>
    regime.chargesVat
      ? legalName(regime.name)
      : `${legalName(regime.name)} (${t('settings.taxRegime.withoutVat')})`
  const regimes = (data?.regimes ?? []).map((regime) => ({
    code: regime.code,
    name: nameOf(regime),
  }))
  const written = (code: string) => regimes.find((each) => each.code === code)?.name ?? code
  const periods = data ? [{ validFrom: undefined, taxRegime: data.initial }, ...data.settings] : []
  // The last one that has begun; the first holds until a choice begins.
  const current = periods.findLast(({ validFrom }) => !validFrom || validFrom <= today)
  return (
    <>
      <DataTable
        title={t('settings.taxRegime.title')}
        intro={t('settings.taxRegime.intro')}
        query={taxRegime}
        action={
          data && (
            <Button size="sm" onClick={() => setSetting(true)}>
              {t('settings.taxRegime.add')}
            </Button>
          )
        }
        columns={[
          { label: t('settings.taxRegime.validFrom') },
          { label: t('settings.taxRegime.regime') },
          { label: t('settings.taxRegime.state') },
        ]}
        rows={periods.map((period) => {
          const { validFrom } = period
          const name = written(period.taxRegime)
          return {
            key: validFrom ?? 'initial',
            cells: [
              validFrom ? format.day(validFrom) : t('settings.taxRegime.initial'),
              name,
              period === current ? (
                <Badge key="state">{t('settings.taxRegime.states.current')}</Badge>
              ) : validFrom && validFrom > today ? (
                t('settings.taxRegime.states.future')
              ) : (
                t('settings.taxRegime.states.past')
              ),
            ],
            menu: validFrom
              ? {
                  of: format.day(validFrom),
                  items: [
                    {
                      label: t('settings.taxRegime.remove'),
                      destructive: true,
                      onSelect: () =>
                        deletion.ask({
                          label: t('settings.taxRegime.removeTitle'),
                          text: t('settings.taxRegime.removeConfirm', {
                            name,
                            day: format.day(validFrom),
                          }),
                          warning: <PriceWarning />,
                          act: () => remove.mutateAsync({ validFrom }),
                        }),
                    },
                  ],
                }
              : undefined,
          }
        })}
        empty={t('common.none')}
      />
      {setting && data && (
        <TaxRegimeDialog
          regimes={regimes}
          initial={data.current}
          onClose={() => setSetting(false)}
        />
      )}
      {deletion.dialog}
    </>
  )
}

function TaxRegimeDialog({
  regimes,
  initial,
  onClose,
}: {
  regimes: { code: string; name: string }[]
  initial: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [validFrom, setValidFrom] = useState('')
  const [chosen, setChosen] = useState(initial)
  const set = useMutation(api.taxRegime.set.mutationOptions({ onSuccess: onClose }))
  return (
    <FormDialog
      title={t('settings.taxRegime.add')}
      submitLabel={t('settings.taxRegime.save')}
      pending={set.isPending}
      error={set.error}
      onClose={onClose}
      onSubmit={() => set.mutate({ validFrom, taxRegime: chosen })}
    >
      <DialogText>{t('settings.taxRegime.saveIntro')}</DialogText>
      <Field label={t('settings.taxRegime.regime')} className="sm:col-span-2">
        {(id) => (
          <Select id={id} value={chosen} onChange={(event) => setChosen(event.target.value)}>
            {regimes.map((regime) => (
              <option key={regime.code} value={regime.code}>
                {regime.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t('settings.taxRegime.validFrom')}>
        {(id) => (
          <Input
            id={id}
            type="date"
            required
            value={validFrom}
            onChange={(event) => setValidFrom(event.target.value)}
          />
        )}
      </Field>
      <div className="sm:col-span-2">
        <Notice tone="warning">
          <PriceWarning />
        </Notice>
      </div>
    </FormDialog>
  )
}

type Unit = 'percent' | 'pricePerKwh' | 'years'

/** How many decimals a User may type of a value: it is stored as a whole number of its smallest part. */
const decimalsOf: Record<Unit, number> = { percent: 2, pricePerKwh: 4, years: 0 }

/** A number a User typed, with a decimal comma or point, as a whole number of its smallest part. */
function parseValue(text: string, unit: Unit): number | undefined {
  const decimals = decimalsOf[unit]
  const match = /^(\d{1,6})(?:[.,](\d+))?$/.exec(text.trim())
  if (!match || (match[2]?.length ?? 0) > decimals) return undefined
  return Number(match[1]) * 10 ** decimals + Number((match[2] ?? '').padEnd(decimals, '0') || '0')
}

type Series = {
  key: string
  name: InEveryLanguage
  unit: Unit
  dating: 'fromDay' | 'calendarYear'
  source: string
  isVatRate: boolean
  shipped: { validFrom: string; value: number }[]
  current: { value: number; overrideId: string | null } | null
  overrides: {
    id: string
    validFrom: string
    value: number
    reason: string
    createdBy: string
    createdAt: string
    removedBy: string | null
    removedAt: string | null
    shipped: { validFrom: string; value: number | null }[]
    differs: boolean
  }[]
}

type Dated = { validFrom: string; value: number | null }

/** How the values of a series are written, and the days or years they hold for. */
function useWritten() {
  const { t } = useTranslation()
  const format = useFormat()
  const amount = ({ unit }: Series, value: number) =>
    unit === 'percent'
      ? format.rate(value)
      : unit === 'pricePerKwh'
        ? format.price(String(value / 10_000))
        : t('settings.referenceValues.years', { count: value })
  const dated = ({ dating }: Series, day: string) =>
    dating === 'calendarYear'
      ? t('settings.referenceValues.forYear', { year: day.slice(0, 4) })
      : t('settings.referenceValues.fromDay', { day: format.day(day) })
  /** Shipped values, one per line. */
  const shipped = (series: Series, values: Dated[]) =>
    values.length === 0
      ? t('settings.referenceValues.noneShipped')
      : values.map(({ validFrom, value }) => (
          <span key={validFrom} className="block">
            {value === null ? t('settings.referenceValues.noneShipped') : amount(series, value)}{' '}
            {dated(series, validFrom)}
          </span>
        ))
  return { amount, dated, shipped }
}

/** Every Reference Value the release ships, and below them the Overrides of the Operator. */
function ReferenceValues() {
  const { t } = useTranslation()
  const format = useFormat()
  const legalName = useLegalName()
  const written = useWritten()
  const values = useQuery(api.referenceValues.list.queryOptions())
  const remove = useMutation(api.referenceValues.removeOverride.mutationOptions())
  const deletion = useDeletion()
  const [creating, setCreating] = useState(false)
  const all: Series[] = values.data ?? []
  return (
    <>
      <DataTable
        title={t('settings.referenceValues.title')}
        intro={t('settings.referenceValues.intro')}
        query={values}
        columns={[
          { label: t('settings.referenceValues.name') },
          { label: t('settings.referenceValues.shipped') },
          { label: t('settings.referenceValues.current') },
        ]}
        rows={all.map((series) => ({
          key: series.key,
          cells: [
            <>
              <span className="font-medium">{legalName(series.name)}</span>
              <span className="block text-xs text-muted-foreground">
                {t('settings.referenceValues.source', { source: series.source })}
              </span>
            </>,
            written.shipped(series, series.shipped),
            series.current ? (
              <>
                <span className="font-medium">{written.amount(series, series.current.value)}</span>{' '}
                {series.current.overrideId && (
                  <Badge tone="warning">{t('settings.referenceValues.byOverride')}</Badge>
                )}
              </>
            ) : (
              t('settings.referenceValues.currentNone')
            ),
          ],
        }))}
        empty={t('common.none')}
      />
      <DataTable
        title={t('settings.referenceValues.overrides')}
        intro={t('settings.referenceValues.overridesIntro')}
        query={values}
        action={
          values.data && (
            <Button size="sm" onClick={() => setCreating(true)}>
              {t('settings.referenceValues.add')}
            </Button>
          )
        }
        columns={[
          { label: t('settings.referenceValues.name') },
          { label: t('settings.referenceValues.override') },
          { label: t('settings.referenceValues.besideShipped') },
          { label: t('settings.referenceValues.reason') },
        ]}
        rows={all.flatMap((series) =>
          series.overrides.map((override) => {
            const removed = override.removedAt !== null
            const value = `${written.amount(series, override.value)} ${written.dated(series, override.validFrom)}`
            return {
              key: override.id,
              muted: removed,
              cells: [
                legalName(series.name),
                removed ? (
                  <>
                    <s>{value}</s> <Badge>{t('settings.referenceValues.removed')}</Badge>
                  </>
                ) : (
                  <span key="value" className="font-medium">
                    {value}
                  </span>
                ),
                removed ? (
                  '–'
                ) : (
                  <>
                    {written.shipped(series, override.shipped)}
                    <Badge tone={override.differs ? 'warning' : 'neutral'}>
                      {override.differs
                        ? t('settings.referenceValues.differs')
                        : t('settings.referenceValues.sameAsShipped')}
                    </Badge>
                  </>
                ),
                <>
                  {override.reason}
                  <span className="block text-xs text-muted-foreground">
                    {t('settings.referenceValues.createdBy', {
                      user: override.createdBy,
                      time: format.time(override.createdAt),
                    })}
                  </span>
                  {override.removedAt !== null && (
                    <span className="block text-xs text-muted-foreground">
                      {t('settings.referenceValues.removedBy', {
                        user: override.removedBy ?? '',
                        time: format.time(override.removedAt),
                      })}
                    </span>
                  )}
                </>,
              ],
              menu: removed
                ? undefined
                : {
                    of: `${legalName(series.name)}, ${value}`,
                    items: [
                      {
                        label: t('settings.referenceValues.remove'),
                        destructive: true,
                        onSelect: () =>
                          deletion.ask({
                            label: t('settings.referenceValues.removeTitle'),
                            text: t('settings.referenceValues.removeConfirm', {
                              value,
                              name: legalName(series.name),
                            }),
                            warning: series.isVatRate && <PriceWarning />,
                            act: () => remove.mutateAsync({ id: override.id }),
                          }),
                      },
                    ],
                  },
            }
          }),
        )}
        empty={t('settings.referenceValues.noOverrides')}
      />
      {creating && all[0] && (
        <OverrideDialog all={all} first={all[0]} onClose={() => setCreating(false)} />
      )}
      {deletion.dialog}
    </>
  )
}

/** Creates an Override of the chosen Reference Value, with what the release ships in view. */
function OverrideDialog({
  all,
  first,
  onClose,
}: {
  all: Series[]
  first: Series
  onClose: () => void
}) {
  const { t } = useTranslation()
  const legalName = useLegalName()
  const written = useWritten()
  const create = useMutation(
    api.referenceValues.createOverride.mutationOptions({ onSuccess: onClose }),
  )
  const [series, setSeries] = useState(first)
  const [validFrom, setValidFrom] = useState('')
  const [value, setValue] = useState('')
  const [reason, setReason] = useState('')
  const [invalid, setInvalid] = useState(false)
  const byYear = series.dating === 'calendarYear'
  return (
    <FormDialog
      title={t('settings.referenceValues.add')}
      submitLabel={t('settings.referenceValues.save')}
      pending={create.isPending}
      error={create.error}
      onClose={onClose}
      onSubmit={() => {
        const parsed = parseValue(value, series.unit)
        setInvalid(parsed === undefined)
        if (parsed === undefined) return
        create.mutate({
          series: series.key,
          validFrom: byYear ? `${validFrom}-01-01` : validFrom,
          value: parsed,
          reason,
        })
      }}
    >
      <Field label={t('settings.referenceValues.name')} className="sm:col-span-2">
        {(id) => (
          <Select
            id={id}
            value={series.key}
            onChange={(event) => {
              const chosen = all.find((each) => each.key === event.target.value) ?? first
              // A day is no year, and a price no number of years.
              if (chosen.dating !== series.dating) setValidFrom('')
              if (chosen.unit !== series.unit) setValue('')
              setInvalid(false)
              setSeries(chosen)
            }}
          >
            {all.map((each) => (
              <option key={each.key} value={each.key}>
                {legalName(each.name)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="text-sm sm:col-span-2">
        <p className="text-xs font-medium text-muted-foreground">
          {t('settings.referenceValues.shipped')}
        </p>
        {written.shipped(series, series.shipped)}
      </div>
      <Field
        label={
          byYear ? t('settings.referenceValues.year') : t('settings.referenceValues.validFrom')
        }
      >
        {(id) => (
          <Input
            // A date and a year are different controls.
            key={series.dating}
            id={id}
            required
            value={validFrom}
            onChange={(event) => setValidFrom(event.target.value)}
            {...(byYear
              ? { type: 'number', inputMode: 'numeric', min: 2000, max: 2999, step: 1 }
              : { type: 'date' })}
          />
        )}
      </Field>
      <Field label={t(`settings.referenceValues.value.${series.unit}`)}>
        {(id) => (
          <Input
            id={id}
            inputMode="decimal"
            required
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        )}
      </Field>
      <Field label={t('settings.referenceValues.reason')} className="sm:col-span-2">
        {(id) => (
          <Input
            id={id}
            required
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        )}
      </Field>
      {invalid && (
        <div className="sm:col-span-2">
          <Notice tone="error">{t('settings.referenceValues.valueInvalid')}</Notice>
        </div>
      )}
      {series.isVatRate && (
        <div className="sm:col-span-2">
          <Notice tone="warning">
            <PriceWarning />
          </Notice>
        </div>
      )}
    </FormDialog>
  )
}
