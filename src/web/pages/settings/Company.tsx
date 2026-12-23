import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AddressFields } from '@/components/AddressFields'
import { Card } from '@/components/Card'
import { FormDialog } from '@/components/Dialog'
import { EditableCard, EditForm } from '@/components/EditForm'
import { Facts } from '@/components/Facts'
import { Field } from '@/components/Field'
import { NotLoaded } from '@/components/NotLoaded'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useDeletion } from '@/components/useDeletion'
import { api } from '@/lib/api'
import { useLanguage } from '@/lib/jurisdiction'
import { type Language, languages } from '../../../shared/i18n/index.ts'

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
  footerTexts: Record<Language, string>
}
type StoredLogo = { mediaType: string; dataUrl: string }

/** The company: what is printed of the Operator on every document, and the logo. */
export function Company() {
  const { t } = useTranslation()
  const operator = useQuery(api.operator.get.queryOptions())
  const [editing, setEditing] = useState(false)
  if (!operator.data) {
    return (
      <Card title={t('settings.operator')}>
        <NotLoaded query={operator} />
      </Card>
    )
  }
  const { logo, ...masterData } = operator.data
  return (
    <>
      <EditableCard
        title={t('settings.operator')}
        intro={t('settings.intro')}
        editing={editing}
        onEditing={setEditing}
        form={(close) => <MasterDataForm initial={masterData} onClose={close} />}
      >
        <MasterDataFacts data={masterData} />
      </EditableCard>
      {!editing && <Logo logo={logo} />}
    </>
  )
}

/** The tax identifiers the Jurisdiction declares for the Operator, named in the language of the User. */
function useTaxIdentifiers() {
  const language = useLanguage()
  const session = useQuery(api.session.me.queryOptions()).data
  return (session?.jurisdiction.operatorTaxIdentifiers ?? []).map(({ scheme, label }) => ({
    scheme,
    label: label[language],
  }))
}

/** Begins a further part of the master data, within the one block they share. */
function Group({ title, intro }: { title: string; intro?: string }) {
  return (
    <div className="mt-2 border-t pt-5 sm:col-span-2">
      <h3 className="text-sm font-semibold">{title}</h3>
      {intro && <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{intro}</p>}
    </div>
  )
}

function MasterDataFacts({ data }: { data: MasterData }) {
  const { t } = useTranslation()
  const identifiers = useTaxIdentifiers()
  const fact = (label: string, value: string) => ({ label, value: value || '–' })
  return (
    <div className="space-y-4">
      <Facts
        facts={[
          fact(t('settings.companyName'), data.companyName),
          fact(t('settings.nameLine2'), data.nameLine2),
          fact(t('address.street'), data.street),
          fact(t('address.postalCode'), data.postalCode),
          fact(t('address.city'), data.city),
          fact(t('address.country'), data.country),
          ...identifiers.map(({ scheme, label }) => fact(label, data.taxIdentifiers[scheme] ?? '')),
          fact(t('settings.email'), data.email),
          fact(t('settings.phone'), data.phone),
          fact(t('settings.website'), data.website),
        ]}
      />
      <Group title={t('settings.bank')} intro={t('settings.bankIntro')} />
      <Facts
        facts={[
          // What is printed while no other holder is entered.
          fact(t('settings.accountHolder'), data.accountHolder || data.companyName),
          fact(t('settings.iban'), data.iban),
          fact(t('settings.bic'), data.bic),
          fact(t('settings.bankName'), data.bankName),
        ]}
      />
      <Group title={t('settings.payment')} intro={t('settings.paymentTermHint')} />
      <Facts
        facts={[
          fact(
            t('settings.paymentTermDays'),
            data.paymentTermDays === null ? '' : String(data.paymentTermDays),
          ),
        ]}
      />
      <Group title={t('settings.footer')} intro={t('settings.footerIntro')} />
      <Facts
        facts={languages.map((language) => ({
          label: t(`settings.footerTexts.${language}`),
          value: (
            <span lang={language} className="whitespace-pre-line">
              {data.footerTexts[language] || '–'}
            </span>
          ),
        }))}
      />
    </div>
  )
}

/** Company master data, bank details, payment term and footer texts: one form, saved as one. */
function MasterDataForm({ initial, onClose }: { initial: MasterData; onClose: () => void }) {
  const { t } = useTranslation()
  const identifiers = useTaxIdentifiers()
  // What the User started from, even when the data is read again meanwhile.
  const [before] = useState(initial)
  const [data, setData] = useState(initial)
  const save = useMutation(api.operator.save.mutationOptions({ onSuccess: onClose }))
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
    <EditForm
      submitLabel={t('settings.saveOperator')}
      changed={JSON.stringify(data) !== JSON.stringify(before)}
      pending={save.isPending}
      error={save.error}
      onCancel={onClose}
      onSubmit={() => save.mutate(data)}
    >
      <Field label={t('settings.companyName')} className="sm:col-span-2">
        {text('companyName', { autoComplete: 'organization' })}
      </Field>
      <Field
        label={t('settings.nameLine2')}
        optional
        hint={t('settings.nameLine2Hint')}
        className="sm:col-span-2"
      >
        {text('nameLine2')}
      </Field>
      <AddressFields value={data} onChange={setData} />
      <div className="hidden sm:block" />
      {identifiers.map(({ scheme, label }) => (
        <Field key={scheme} label={label}>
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
      <Field label={t('settings.email')} optional hint={t('settings.contactHint')}>
        {text('email', { type: 'email', autoComplete: 'email' })}
      </Field>
      <Field label={t('settings.phone')} optional>
        {text('phone', { type: 'tel', autoComplete: 'tel' })}
      </Field>
      <Field label={t('settings.website')} optional>
        {text('website')}
      </Field>
      <Group title={t('settings.bank')} intro={t('settings.bankIntro')} />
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
      <Field label={t('settings.bic')} optional>
        {text('bic', { autoComplete: 'off', spellCheck: false })}
      </Field>
      <Field label={t('settings.bankName')} optional>
        {text('bankName')}
      </Field>
      <Group title={t('settings.payment')} />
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
      <Group title={t('settings.footer')} intro={t('settings.footerIntro')} />
      {languages.map((language) => (
        <Field key={language} label={t(`settings.footerTexts.${language}`)}>
          {(id) => (
            <Textarea
              id={id}
              lang={language}
              maxLength={1500}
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
    </EditForm>
  )
}

/** A file as base64, the way the API takes a logo. */
const base64Of = async (file: File) => {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** The logo, apart from the master data: it is uploaded, replaced and removed on its own. */
function Logo({ logo }: { logo: StoredLogo | null }) {
  const { t } = useTranslation()
  const remove = useMutation(api.operator.removeLogo.mutationOptions())
  const [uploading, setUploading] = useState(false)
  const deletion = useDeletion()
  const upload = logo ? t('settings.logoReplace') : t('settings.logoUpload')
  return (
    <Card
      title={t('settings.logo')}
      intro={t('settings.logoIntro')}
      action={
        <>
          <Button variant="outline" size="sm" onClick={() => setUploading(true)}>
            {upload}
          </Button>
          {logo && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                deletion.ask({
                  label: t('settings.logoRemove'),
                  text: t('settings.logoRemoveConfirm'),
                  act: () => remove.mutateAsync(),
                })
              }
            >
              {t('settings.logoRemove')}
            </Button>
          )}
        </>
      }
    >
      {logo ? (
        <img
          src={logo.dataUrl}
          alt={t('settings.logoAlt')}
          className="max-h-20 max-w-64 rounded border bg-white object-contain p-2"
        />
      ) : (
        <p className="text-sm text-muted-foreground">{t('settings.logoNone')}</p>
      )}
      {uploading && <LogoDialog title={upload} onClose={() => setUploading(false)} />}
      {deletion.dialog}
    </Card>
  )
}

function LogoDialog({ title, onClose }: { title: string; onClose: () => void }) {
  const { t } = useTranslation()
  const [file, setFile] = useState<File>()
  const save = useMutation(api.operator.saveLogo.mutationOptions({ onSuccess: onClose }))
  return (
    <FormDialog
      title={title}
      submitLabel={t('settings.logoSave')}
      pending={save.isPending}
      disabled={!file}
      error={save.error}
      onClose={onClose}
      onSubmit={async () => file && save.mutate({ data: await base64Of(file) })}
    >
      <Field
        label={t('settings.logoFile')}
        hint={t('settings.logoFileHint')}
        className="sm:col-span-2"
      >
        {(id) => (
          <Input
            id={id}
            type="file"
            accept="image/png,image/jpeg"
            className="h-auto py-1.5"
            onChange={(event) => setFile(event.target.files?.[0])}
          />
        )}
      </Field>
    </FormDialog>
  )
}
