import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { type Address, AddressFields } from '@/components/AddressFields'
import { type BillingMode, BillingModeField } from '@/components/BillingModeField'
import { Card, Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useLanguage } from '@/lib/jurisdiction'
import { useFailureText } from '@/lib/refusal'
import type { CustomerKind } from '../../shared/customer-kind.ts'
import { type Language, languages } from '../../shared/i18n/index.ts'

export type CustomerData = Address & {
  kind: CustomerKind
  name: string
  contactPerson: string
  email: string | null
  defaultBillingMode: BillingMode
  taxIdentifiers: { scheme: string; value: string }[]
  customerReference: string
  documentLanguage: Language
}

/** A new Customer, but for the country: that is the one of the Jurisdiction. */
const blank: Omit<CustomerData, 'country'> = {
  kind: 'private',
  name: '',
  contactPerson: '',
  street: '',
  postalCode: '',
  city: '',
  email: null,
  defaultBillingMode: 'invoiced',
  taxIdentifiers: [],
  customerReference: '',
  documentLanguage: 'de',
}

/**
 * The master data of a Customer: for creating one and for editing. A contact
 * person exists for a business only, and the tax identifiers are those the
 * Jurisdiction declares for a Customer of the kind.
 */
export function CustomerForm({
  initial,
  submitLabel,
  pending,
  error,
  saved,
  onSubmit,
}: {
  initial?: CustomerData
  submitLabel: string
  pending: boolean
  error: unknown
  saved?: boolean
  onSubmit: (data: CustomerData) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  // The shell has loaded the session before any page shows.
  const session = useQuery(api.session.me.queryOptions())
  const failureText = useFailureText()
  const [data, setData] = useState<CustomerData>(
    initial ?? { ...blank, country: session.data?.jurisdiction.country ?? '' },
  )
  const business = data.kind === 'business'
  const identifiers = (session.data?.jurisdiction.customerTaxIdentifiers ?? []).filter(
    ({ customerKinds }) => customerKinds.includes(data.kind),
  )
  const identifier = (scheme: string) =>
    data.taxIdentifiers.find((each) => each.scheme === scheme)?.value ?? ''
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit({
          ...data,
          taxIdentifiers: identifiers.flatMap(({ scheme }) =>
            identifier(scheme).trim() ? [{ scheme, value: identifier(scheme) }] : [],
          ),
        })
      }}
    >
      <Field label={t('customers.kind')}>
        {(id) => (
          <Select
            id={id}
            value={data.kind}
            onChange={(event) =>
              setData({ ...data, kind: event.target.value as CustomerData['kind'] })
            }
          >
            <option value="private">{t('customers.kinds.private')}</option>
            <option value="business">{t('customers.kinds.business')}</option>
          </Select>
        )}
      </Field>
      <Field label={business ? t('customers.companyName') : t('customers.name')}>
        {(id) => (
          <Input
            id={id}
            required
            value={data.name}
            onChange={(event) => setData({ ...data, name: event.target.value })}
          />
        )}
      </Field>
      {business && (
        <Field label={t('customers.contactPerson')}>
          {(id) => (
            <Input
              id={id}
              value={data.contactPerson}
              maxLength={200}
              onChange={(event) => setData({ ...data, contactPerson: event.target.value })}
            />
          )}
        </Field>
      )}
      {identifiers.map(({ scheme, label }) => (
        <Field key={scheme} label={t('customers.taxIdentifier', { label: label[language] })}>
          {(id) => (
            <Input
              id={id}
              value={identifier(scheme)}
              maxLength={50}
              onChange={(event) =>
                setData({
                  ...data,
                  taxIdentifiers: [
                    ...data.taxIdentifiers.filter((each) => each.scheme !== scheme),
                    { scheme, value: event.target.value },
                  ],
                })
              }
            />
          )}
        </Field>
      ))}
      <AddressFields value={data} onChange={setData} />
      <p className="text-xs text-muted-foreground sm:col-span-2">{t('customers.addressHint')}</p>
      <Field label={t('customers.email')} hint={t('customers.emailHint')}>
        {(id) => (
          <Input
            id={id}
            type="email"
            autoComplete="email"
            maxLength={200}
            value={data.email ?? ''}
            onChange={(event) => setData({ ...data, email: event.target.value })}
          />
        )}
      </Field>
      <BillingModeField
        label={t('customers.defaultBillingMode')}
        value={data.defaultBillingMode}
        onChange={(defaultBillingMode) => setData({ ...data, defaultBillingMode })}
      />
      <Field label={t('customers.documentLanguage')} hint={t('customers.documentLanguageHint')}>
        {(id) => (
          <Select
            id={id}
            value={data.documentLanguage}
            onChange={(event) =>
              setData({ ...data, documentLanguage: event.target.value as Language })
            }
          >
            {languages.map((each) => (
              <option key={each} value={each}>
                {t(`language.${each}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t('customers.customerReference')} hint={t('customers.customerReferenceHint')}>
        {(id) => (
          <Input
            id={id}
            maxLength={200}
            value={data.customerReference}
            onChange={(event) => setData({ ...data, customerReference: event.target.value })}
          />
        )}
      </Field>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {submitLabel}
        </Button>
        {saved && <span className="text-sm text-muted-foreground">{t('common.saved')}</span>}
      </div>
      {error ? (
        <div className="sm:col-span-2">
          <Notice tone="error">{failureText(error)}</Notice>
        </div>
      ) : null}
    </form>
  )
}

/** The Customers, with a search by name or Customer Number, and the form that creates one. */
export function Customers() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const searching = search.trim() !== ''
  const [archived, setArchived] = useState(false)
  const customers = useQuery(
    api.customers.list.queryOptions(searching ? { search, archived } : { archived }, {
      // The table keeps its rows while the next search is under way.
      placeholderData: keepPreviousData,
    }),
  )
  const create = useMutation(
    api.customers.create.mutationOptions({
      onSuccess: (customer) => navigate(`/customers/${customer.id}`),
    }),
  )

  return (
    <>
      <PageHeader title={t('nav.customers')} />
      <DataTable
        title={t('nav.customers')}
        query={customers}
        filters={
          <>
            <Field label={t('common.search')} className="w-full max-w-sm">
              {(id) => (
                <Input
                  id={id}
                  type="search"
                  placeholder={t('customers.search')}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              )}
            </Field>
            <label className="flex items-center gap-2 py-2 text-sm">
              <input
                type="checkbox"
                checked={archived}
                onChange={(event) => setArchived(event.target.checked)}
              />
              {t('customers.showArchived')}
            </label>
          </>
        }
        narrowed={
          (searching || archived) && {
            empty: searching ? t('customers.noMatch') : t('customers.emptyArchived'),
            onReset: () => {
              setSearch('')
              setArchived(false)
            },
          }
        }
        empty={t('customers.empty')}
        columns={[
          { label: t('customers.customerNumber') },
          { label: t('customers.name') },
          { label: t('customers.kind') },
          { label: t('customers.city') },
        ]}
        rows={(customers.data ?? []).map((customer) => ({
          key: customer.id,
          cells: [
            customer.customerNumber,
            <Link key="name" to={`/customers/${customer.id}`} className="font-medium underline">
              {customer.name}
            </Link>,
            t(`customers.kinds.${customer.kind}`),
            customer.city || '–',
          ],
        }))}
      />
      <Card title={t('customers.new')}>
        <CustomerForm
          submitLabel={t('customers.create')}
          pending={create.isPending}
          error={create.error}
          onSubmit={(data) => create.mutate(data)}
        />
      </Card>
    </>
  )
}
