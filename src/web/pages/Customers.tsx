import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { type Address, AddressFields } from '@/components/AddressFields'
import { BillingModeField } from '@/components/BillingModeField'
import { Card, Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { Field } from '@/components/Field'
import { PageTitle } from '@/components/PageTitle'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFailureText } from '@/lib/refusal'

export type CustomerData = Address & {
  kind: 'private' | 'business'
  name: string
  contactPerson: string
  email: string | null
  defaultBillingMode: 'invoiced'
  taxIdentifiers: { scheme: string; value: string }[]
  customerReference: string
}

const blank: CustomerData = {
  kind: 'private',
  name: '',
  contactPerson: '',
  street: '',
  postalCode: '',
  city: '',
  country: 'DE',
  email: null,
  defaultBillingMode: 'invoiced',
  taxIdentifiers: [],
  customerReference: '',
}

/** The one tax identifier a Customer can have: the VAT ID of a business. */
const vatIdScheme = 'ustIdNr'

/**
 * The master data of a Customer: for creating one and for editing. A contact
 * person and a VAT ID exist for a business only.
 */
export function CustomerForm({
  initial = blank,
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
  onSubmit: (
    data: CustomerData & { taxIdentifiers: { scheme: 'ustIdNr'; value: string }[] },
  ) => void
}) {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const [data, setData] = useState(initial)
  const [vatId, setVatId] = useState(
    initial.taxIdentifiers.find(({ scheme }) => scheme === vatIdScheme)?.value ?? '',
  )
  const business = data.kind === 'business'
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit({
          ...data,
          taxIdentifiers: business && vatId.trim() ? [{ scheme: vatIdScheme, value: vatId }] : [],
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
        <>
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
          <Field label={t('customers.vatId')}>
            {(id) => (
              <Input
                id={id}
                value={vatId}
                maxLength={50}
                onChange={(event) => setVatId(event.target.value)}
              />
            )}
          </Field>
        </>
      )}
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
  const customers = useQuery(
    api.customers.list.queryOptions(searching ? { search } : undefined, {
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
      <PageTitle>{t('nav.customers')}</PageTitle>
      <Card>
        <div className="mb-4 max-w-sm">
          <Field label={t('common.search')}>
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
        </div>
        <DataTable
          empty={
            customers.isPending
              ? t('app.loading')
              : searching
                ? t('customers.noMatch')
                : t('customers.empty')
          }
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
      </Card>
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
