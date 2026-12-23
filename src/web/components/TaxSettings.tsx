import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Card, Notice } from '@/components/Card'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { useDeletion } from '@/components/useDeletion'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'
import { cn } from '@/lib/utils'

type InEveryLanguage = { de: string; en: string }

/** The name the Jurisdiction gives something, in the language of the User. */
function useLegalName() {
  const { i18n } = useTranslation()
  const language = i18n.resolvedLanguage === 'de' ? 'de' : 'en'
  return (name: InEveryLanguage) => name[language]
}

/** The warning of spec section 14.3: a changed VAT rate or Tax Regime leaves entered prices as they are. */
function PriceWarning() {
  const { t } = useTranslation()
  return (
    <Notice tone="warning">
      {t('settings.taxRegime.priceWarning')}{' '}
      <Link to="/tariffs" className="underline">
        {t('settings.taxRegime.tariffs')}
      </Link>
    </Notice>
  )
}

/** The Tax Regime as a dated setting: the Operator's choices, and a form for a further one. */
export function TaxRegimeCard() {
  const { t } = useTranslation()
  const format = useFormat()
  const legalName = useLegalName()
  const failureText = useFailureText()
  const taxRegime = useQuery(api.taxRegime.get.queryOptions())
  const set = useMutation(api.taxRegime.set.mutationOptions())
  const remove = useMutation(api.taxRegime.remove.mutationOptions())
  const deletion = useDeletion()
  const [validFrom, setValidFrom] = useState('')
  const [chosen, setChosen] = useState('')
  const data = taxRegime.data
  if (!data) {
    return (
      <Card title={t('settings.taxRegime.title')}>
        <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
      </Card>
    )
  }
  const nameOf = (code: string) => {
    const regime = data.regimes.find((each) => each.code === code)
    if (!regime) return code
    return regime.chargesVat
      ? legalName(regime.name)
      : `${legalName(regime.name)} (${t('settings.taxRegime.withoutVat')})`
  }
  return (
    <Card title={t('settings.taxRegime.title')} intro={t('settings.taxRegime.intro')}>
      <p className="text-sm font-medium">
        {t('settings.taxRegime.current', { name: nameOf(data.current) })}
      </p>
      <ul className="mt-3 divide-y rounded-md border text-sm">
        <li className="flex items-center justify-between gap-3 px-3 py-2">
          <span>
            {t('settings.taxRegime.initial')}: {nameOf(data.initial)}
          </span>
        </li>
        {data.settings.map((setting) => (
          <li key={setting.validFrom} className="flex items-center justify-between gap-3 px-3 py-2">
            <span>
              {t('settings.referenceValues.overrideFrom', { day: format.day(setting.validFrom) })}:{' '}
              {nameOf(setting.taxRegime)}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                set.reset()
                deletion.ask({
                  label: t('settings.taxRegime.removeTitle'),
                  text: t('settings.taxRegime.removeConfirm', {
                    name: nameOf(setting.taxRegime),
                    day: format.day(setting.validFrom),
                  }),
                  act: () => remove.mutateAsync({ validFrom: setting.validFrom }),
                })
              }}
            >
              {t('settings.taxRegime.remove')}
            </Button>
          </li>
        ))}
      </ul>
      <form
        className="mt-4 grid gap-4 sm:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault()
          remove.reset()
          set.mutate({ validFrom, taxRegime: chosen || data.initial })
        }}
      >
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
        <Field label={t('settings.taxRegime.regime')}>
          {(id) => (
            <Select
              id={id}
              value={chosen || data.initial}
              onChange={(event) => setChosen(event.target.value)}
            >
              {data.regimes.map((regime) => (
                <option key={regime.code} value={regime.code}>
                  {nameOf(regime.code)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="self-end">
          <Button type="submit" disabled={set.isPending}>
            {t('settings.taxRegime.add')}
          </Button>
        </div>
      </form>
      {(set.isSuccess || remove.isSuccess) && (
        <div className="mt-4">
          <PriceWarning />
        </div>
      )}
      {set.error && (
        <div className="mt-4">
          <Notice tone="error">{failureText(set.error)}</Notice>
        </div>
      )}
      {deletion.dialog}{' '}
    </Card>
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

/** Every Reference Value the release ships, with the Overrides beside them. */
export function ReferenceValuesCard() {
  const { t } = useTranslation()
  const values = useQuery(api.referenceValues.list.queryOptions())
  return (
    <Card title={t('settings.referenceValues.title')} intro={t('settings.referenceValues.intro')}>
      {values.data ? (
        <div className="space-y-8">
          {values.data.map((series) => (
            <ReferenceValueSeries key={series.key} series={series} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
      )}
    </Card>
  )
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

function ReferenceValueSeries({ series }: { series: Series }) {
  const { t } = useTranslation()
  const format = useFormat()
  const legalName = useLegalName()
  const failureText = useFailureText()
  const create = useMutation(api.referenceValues.createOverride.mutationOptions())
  const remove = useMutation(api.referenceValues.removeOverride.mutationOptions())
  const deletion = useDeletion()
  const [validFrom, setValidFrom] = useState('')
  const [value, setValue] = useState('')
  const [reason, setReason] = useState('')
  const [invalid, setInvalid] = useState(false)
  const byYear = series.dating === 'calendarYear'

  const written = (amount: number) =>
    series.unit === 'percent'
      ? format.rate(amount)
      : series.unit === 'pricePerKwh'
        ? format.price(String(amount / 10_000))
        : t('settings.referenceValues.years', { count: amount })
  const dated = (day: string, kind: 'shipped' | 'override') =>
    byYear
      ? t(`settings.referenceValues.${kind}Year`, { year: day.slice(0, 4) })
      : t(`settings.referenceValues.${kind}From`, { day: format.day(day) })

  return (
    <section>
      <h3 className="text-sm font-semibold">{legalName(series.name)}</h3>
      <p className="text-xs text-muted-foreground">
        {t('settings.referenceValues.source', { source: series.source })}
      </p>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">{t('settings.referenceValues.shipped')}</dt>
        <dd>
          {series.shipped.length === 0
            ? t('settings.referenceValues.noneShipped')
            : series.shipped
                .map(
                  (shipped) => `${written(shipped.value)} ${dated(shipped.validFrom, 'shipped')}`,
                )
                .join(' · ')}
        </dd>
        <dt className="text-muted-foreground">{t('settings.referenceValues.current')}</dt>
        <dd className="font-medium">
          {series.current
            ? `${written(series.current.value)}${series.current.overrideId ? ` (${t('settings.referenceValues.byOverride')})` : ''}`
            : t('settings.referenceValues.currentNone')}
        </dd>
      </dl>
      <h4 className="mt-3 text-sm font-medium">{t('settings.referenceValues.overrides')}</h4>
      {series.overrides.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('settings.referenceValues.noOverrides')}</p>
      ) : (
        <ul className="mt-1 divide-y rounded-md border text-sm">
          {series.overrides.map((override) => {
            const removed = override.removedAt !== null
            return (
              <li
                key={override.id}
                className={cn(
                  'flex flex-wrap items-start justify-between gap-3 px-3 py-2',
                  removed && 'text-muted-foreground',
                )}
              >
                <div className="space-y-0.5">
                  <p className={cn('font-medium', removed && 'line-through')}>
                    {written(override.value)} {dated(override.validFrom, 'override')}
                  </p>
                  <p>
                    {t('settings.referenceValues.reason')}: {override.reason}
                  </p>
                  {!removed && (
                    <p>
                      {t('settings.referenceValues.besideShipped')}{' '}
                      {override.shipped
                        .map(
                          (shipped) =>
                            `${shipped.value === null ? t('settings.referenceValues.noneShipped') : written(shipped.value)} ${dated(shipped.validFrom, 'shipped')}`,
                        )
                        .join(' · ')}{' '}
                      <span className={cn(override.differs && 'font-medium text-amber-900')}>
                        (
                        {override.differs
                          ? t('settings.referenceValues.differs')
                          : t('settings.referenceValues.sameAsShipped')}
                        )
                      </span>
                    </p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {t('settings.referenceValues.createdBy', {
                      user: override.createdBy,
                      time: format.time(override.createdAt),
                    })}
                    {override.removedAt !== null &&
                      ` · ${t('settings.referenceValues.removedBy', {
                        user: override.removedBy ?? '',
                        time: format.time(override.removedAt),
                      })}`}
                  </p>
                </div>
                {!removed && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      create.reset()
                      deletion.ask({
                        label: t('settings.referenceValues.removeTitle'),
                        text: t('settings.referenceValues.removeConfirm', {
                          value: `${written(override.value)} ${dated(override.validFrom, 'override')}`,
                          name: legalName(series.name),
                        }),
                        act: () => remove.mutateAsync({ id: override.id }),
                      })
                    }}
                  >
                    {t('settings.referenceValues.remove')}
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      <form
        className="mt-3 grid gap-4 sm:grid-cols-4"
        onSubmit={(event) => {
          event.preventDefault()
          const parsed = parseValue(value, series.unit)
          setInvalid(parsed === undefined)
          if (parsed === undefined) return
          remove.reset()
          create.mutate(
            {
              series: series.key,
              validFrom: byYear ? `${validFrom}-01-01` : validFrom,
              value: parsed,
              reason,
            },
            {
              onSuccess: () => {
                setValidFrom('')
                setValue('')
                setReason('')
              },
            },
          )
        }}
      >
        <Field
          label={
            byYear ? t('settings.referenceValues.year') : t('settings.referenceValues.validFrom')
          }
        >
          {(id) =>
            byYear ? (
              <Input
                id={id}
                type="number"
                inputMode="numeric"
                min={2000}
                max={2999}
                step={1}
                required
                value={validFrom}
                onChange={(event) => setValidFrom(event.target.value)}
              />
            ) : (
              <Input
                id={id}
                type="date"
                required
                value={validFrom}
                onChange={(event) => setValidFrom(event.target.value)}
              />
            )
          }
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
        <Field label={t('settings.referenceValues.reason')}>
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
        <div className="self-end">
          <Button type="submit" variant="outline" disabled={create.isPending}>
            {t('settings.referenceValues.add')}
          </Button>
        </div>
      </form>
      {invalid && (
        <div className="mt-3">
          <Notice tone="error">{t('settings.referenceValues.valueInvalid')}</Notice>
        </div>
      )}
      {series.isVatRate && (create.isSuccess || remove.isSuccess) && (
        <div className="mt-3">
          <PriceWarning />
        </div>
      )}
      {create.error && (
        <div className="mt-3">
          <Notice tone="error">{failureText(create.error)}</Notice>
        </div>
      )}
      {deletion.dialog}{' '}
    </section>
  )
}
