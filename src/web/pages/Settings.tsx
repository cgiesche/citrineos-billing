import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AddressFields } from '@/components/AddressFields'
import { Card, Notice } from '@/components/Card'
import { EmailSettings } from '@/components/EmailSettings'
import { Field } from '@/components/Field'
import { PageTitle } from '@/components/PageTitle'
import { PurgeListCard, RetentionHorizonCard, UserListCard } from '@/components/Retention'
import { ReferenceValuesCard, TaxRegimeCard } from '@/components/TaxSettings'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useCancellationInvoiceName } from '@/lib/jurisdiction'
import { useFailureText } from '@/lib/refusal'
import { cn } from '@/lib/utils'

type DocumentLanguage = 'de' | 'en'

type MasterData = {
  companyName: string
  nameLine2: string
  street: string
  postalCode: string
  city: string
  country: string
  /** One value per tax identifier the Jurisdiction declares for the Operator, by its scheme. */
  taxIdentifiers: Record<string, string>
  email: string
  phone: string
  website: string
  accountHolder: string
  iban: string
  bic: string
  bankName: string
  paymentTermDays: number | null
  footerTexts: Record<DocumentLanguage, string>
}
type StoredLogo = { mediaType: string; dataUrl: string }

type NumberRange = {
  range: 'invoice' | 'chargingReceipt'
  prefix: string
  withYear: boolean
  counterDigits: number
  nextCounter: number
  nextNumber: string
}

const documentLanguages: DocumentLanguage[] = ['de', 'en']

const textArea =
  'min-h-24 w-full rounded-md border bg-background px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50'

/**
 * The business settings: company master data, logo, the Tax Regime, the two
 * number ranges, and the Reference Values with their Overrides.
 */
export function Settings() {
  const { t } = useTranslation()
  const operator = useQuery(api.operator.get.queryOptions())
  const ranges = useQuery(api.numberRanges.list.queryOptions())
  const loading = <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
  return (
    <>
      <PageTitle>{t('nav.settings')}</PageTitle>
      {operator.data ? (
        <>
          <MasterDataForm initial={operator.data} />
          <Card title={t('settings.logo')} intro={t('settings.logoIntro')}>
            <LogoForm logo={operator.data.logo} />
          </Card>
        </>
      ) : (
        <Card title={t('settings.operator')}>{loading}</Card>
      )}
      <TaxRegimeCard />
      <Card title={t('settings.numberRanges')} intro={t('settings.numberRangesIntro')}>
        {ranges.data ? (
          <div className="grid gap-8 lg:grid-cols-2">
            {ranges.data.map((range) => (
              // A saved range is read again; its form starts over from what is stored.
              <NumberRangeForm key={`${range.range} ${range.nextNumber}`} initial={range} />
            ))}
          </div>
        ) : (
          loading
        )}
      </Card>
      <ReferenceValuesCard />
      <EmailSettings />
      <RetentionHorizonCard />
      <PurgeListCard />
      <UserListCard />
    </>
  )
}

/** Save button and what became of the last save. */
function SaveRow({ save }: { save: { isPending: boolean; isSuccess: boolean; error: unknown } }) {
  const { t } = useTranslation()
  const failureText = useFailureText()
  return (
    <>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={save.isPending}>
          {t('common.save')}
        </Button>
        {save.isSuccess && (
          <span className="text-sm text-muted-foreground">{t('common.saved')}</span>
        )}
      </div>
      {save.error !== null && (
        <div className="sm:col-span-2">
          <Notice tone="error">{failureText(save.error)}</Notice>
        </div>
      )}
    </>
  )
}

/** Company master data, bank details, payment term and footer texts: one form, saved as one. */
function MasterDataForm({ initial }: { initial: MasterData }) {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage === 'de' ? 'de' : 'en'
  const schemes =
    useQuery(api.session.me.queryOptions()).data?.jurisdiction.operatorTaxIdentifiers ?? []
  const [data, setData] = useState<MasterData>(initial)
  const save = useMutation(api.operator.save.mutationOptions())
  const text =
    (
      key:
        | 'companyName'
        | 'nameLine2'
        | 'email'
        | 'phone'
        | 'website'
        | 'bankName'
        | 'bic'
        | 'iban',
      more?: React.ComponentProps<'input'>,
    ) =>
    (id: string) => (
      <Input
        id={id}
        value={data[key]}
        onChange={(event) => setData({ ...data, [key]: event.target.value })}
        {...more}
      />
    )
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        const { logo: _logo, ...masterData } = data as MasterData & { logo?: unknown }
        save.mutate(masterData)
      }}
    >
      <Card title={t('settings.operator')} intro={t('settings.intro')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('settings.companyName')} className="sm:col-span-2">
            {text('companyName', { autoComplete: 'organization' })}
          </Field>
          <Field
            label={t('settings.nameLine2')}
            hint={t('settings.nameLine2Hint')}
            className="sm:col-span-2"
          >
            {text('nameLine2')}
          </Field>
          <AddressFields value={data} onChange={setData} />
          <div className="hidden sm:block" />
          {schemes.map(({ scheme, label }) => (
            <Field key={scheme} label={label[language]}>
              {(id) => (
                <Input
                  id={id}
                  value={data.taxIdentifiers[scheme] ?? ''}
                  onChange={(event) =>
                    setData({
                      ...data,
                      taxIdentifiers: { ...data.taxIdentifiers, [scheme]: event.target.value },
                    })
                  }
                />
              )}
            </Field>
          ))}
          <Field label={t('settings.email')} hint={t('settings.contactHint')}>
            {text('email', { type: 'email', autoComplete: 'email' })}
          </Field>
          <Field label={t('settings.phone')}>
            {text('phone', { type: 'tel', autoComplete: 'tel' })}
          </Field>
          <Field label={t('settings.website')}>{text('website')}</Field>
        </div>
      </Card>

      <Card title={t('settings.bank')} intro={t('settings.bankIntro')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={t('settings.accountHolder')}
            hint={t('settings.accountHolderHint')}
            className="sm:col-span-2"
          >
            {(id) => (
              <Input
                id={id}
                value={data.accountHolder}
                // What is printed while the field is empty.
                placeholder={data.companyName}
                onChange={(event) => setData({ ...data, accountHolder: event.target.value })}
              />
            )}
          </Field>
          <Field label={t('settings.iban')} className="sm:col-span-2">
            {text('iban', { autoComplete: 'off', spellCheck: false })}
          </Field>
          <Field label={t('settings.bic')}>
            {text('bic', { autoComplete: 'off', spellCheck: false })}
          </Field>
          <Field label={t('settings.bankName')}>{text('bankName')}</Field>
        </div>
      </Card>

      <Card title={t('settings.payment')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('settings.paymentTermDays')} hint={t('settings.paymentTermHint')}>
            {(id) => (
              <Input
                id={id}
                type="number"
                inputMode="numeric"
                min={0}
                max={365}
                step={1}
                value={data.paymentTermDays ?? ''}
                onChange={(event) =>
                  setData({
                    ...data,
                    paymentTermDays: event.target.value === '' ? null : Number(event.target.value),
                  })
                }
              />
            )}
          </Field>
        </div>
      </Card>

      <Card title={t('settings.footer')} intro={t('settings.footerIntro')}>
        <div className="grid gap-4 sm:grid-cols-2">
          {documentLanguages.map((language) => (
            <Field key={language} label={t(`settings.footerTexts.${language}`)}>
              {(id) => (
                <textarea
                  id={id}
                  lang={language}
                  maxLength={1500}
                  className={textArea}
                  value={data.footerTexts[language]}
                  onChange={(event) =>
                    setData({
                      ...data,
                      footerTexts: { ...data.footerTexts, [language]: event.target.value },
                    })
                  }
                />
              )}
            </Field>
          ))}
          <SaveRow save={save} />
        </div>
      </Card>
    </form>
  )
}

/** A file as base64, the way the API takes a logo. */
const base64Of = async (file: File) => {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function LogoForm({ logo }: { logo: StoredLogo | null }) {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const save = useMutation(api.operator.saveLogo.mutationOptions())
  const remove = useMutation(api.operator.removeLogo.mutationOptions())
  const error = save.error ?? remove.error
  return (
    <div className="space-y-4">
      {logo ? (
        <img
          src={logo.dataUrl}
          alt={t('settings.logoAlt')}
          className="max-h-20 max-w-64 rounded border bg-white object-contain p-2"
        />
      ) : (
        <p className="text-sm text-muted-foreground">{t('settings.logoNone')}</p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <Field label={t('settings.logoFile')}>
          {(id) => (
            <Input
              id={id}
              type="file"
              accept="image/png,image/jpeg"
              disabled={save.isPending}
              className="h-auto py-1.5"
              onChange={async (event) => {
                const input = event.currentTarget
                const file = input.files?.[0]
                if (!file) return
                remove.reset()
                save.mutate({ data: await base64Of(file) })
                input.value = ''
              }}
            />
          )}
        </Field>
        {logo && (
          <Button
            type="button"
            variant="outline"
            disabled={remove.isPending}
            onClick={() => {
              save.reset()
              remove.mutate()
            }}
          >
            {t('settings.logoRemove')}
          </Button>
        )}
      </div>
      {error && <Notice tone="error">{failureText(error)}</Notice>}
    </div>
  )
}

/** A number as the server will write it: prefix, year and counter, joined by hyphens. */
const exampleNumber = (range: NumberRange, year: string) =>
  [
    ...(range.prefix.trim() === '' ? [] : [range.prefix.trim()]),
    ...(range.withYear ? [year] : []),
    String(range.nextCounter).padStart(range.counterDigits, '0'),
  ].join('-')

function NumberRangeForm({ initial }: { initial: NumberRange }) {
  const { t } = useTranslation()
  const cancellationInvoice = useCancellationInvoiceName()
  const session = useQuery(api.session.me.queryOptions())
  const [range, setRange] = useState(initial)
  const save = useMutation(api.numberRanges.save.mutationOptions())
  // The year of today in the time zone of the instance, as a document issued now would carry it.
  const year = new Intl.DateTimeFormat('en', {
    year: 'numeric',
    timeZone: session.data?.timeZone,
  }).format(new Date())
  const whole = (value: string, least: number) =>
    Math.max(least, Math.trunc(Number(value)) || least)
  const changed =
    range.prefix !== initial.prefix ||
    range.withYear !== initial.withYear ||
    range.counterDigits !== initial.counterDigits ||
    range.nextCounter !== initial.nextCounter
  return (
    <form
      className="grid content-start gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault()
        const { nextNumber: _nextNumber, ...input } = range
        save.mutate(input)
      }}
    >
      <h3 className="text-sm font-semibold sm:col-span-2">
        {t(`settings.ranges.${range.range}`, { cancellationInvoice })}
      </h3>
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
      <p className={cn('text-sm sm:col-span-2', !changed && 'text-muted-foreground')}>
        {changed
          ? t('settings.nextNumberAfterSave', { number: exampleNumber(range, year) })
          : t('settings.nextNumber', { number: initial.nextNumber })}
      </p>
      <SaveRow save={save} />
    </form>
  )
}
