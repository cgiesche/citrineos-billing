import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { type Address, AddressFields } from '@/components/AddressFields'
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
  customerReference: string
}

const blank: CustomerData = {
  kind: 'private',
  name: '',
  street: '',
  postalCode: '',
  city: '',
  country: 'DE',
  customerReference: '',
}

/** Kind, name, postal address and Customer Reference of a Customer: for creating one and for editing. */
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
  onSubmit: (data: CustomerData) => void
}) {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const [data, setData] = useState(initial)
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit(data)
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
      <Field label={t('customers.name')}>
        {(id) => (
          <Input
            id={id}
            required
            value={data.name}
            onChange={(event) => setData({ ...data, name: event.target.value })}
          />
        )}
      </Field>
      <AddressFields value={data} onChange={setData} />
      <p className="text-xs text-muted-foreground sm:col-span-2">{t('customers.addressHint')}</p>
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

/** The Customers, and the form that creates one. */
export function Customers() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const customers = useQuery(api.customers.list.queryOptions())
  const create = useMutation(
    api.customers.create.mutationOptions({
      onSuccess: (customer) => navigate(`/customers/${customer.id}`),
    }),
  )

  return (
    <>
      <PageTitle>{t('nav.customers')}</PageTitle>
      <Card>
        <DataTable
          empty={customers.isPending ? t('app.loading') : t('customers.empty')}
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
