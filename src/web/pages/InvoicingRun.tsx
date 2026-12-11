import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { Card, Notice } from '@/components/Card'
import { Field } from '@/components/Field'
import { InvoiceList } from '@/components/InvoiceList'
import { PageTitle } from '@/components/PageTitle'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import { previousMonth } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'

/** Creating a Draft for one Customer and a Billing Period, and the Drafts there are. */
export function InvoicingRun() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const failureText = useFailureText()
  const customers = useQuery(api.customers.list.queryOptions())
  const invoices = useQuery(api.invoices.list.queryOptions())
  const [customerId, setCustomerId] = useState('')
  const [period, setPeriod] = useState(previousMonth)
  const create = useMutation(
    api.invoices.createDraft.mutationOptions({
      // Several Drafts stand in the list below; a single one opens at once.
      onSuccess: (created) => {
        if (created.drafts.length === 1) navigate(`/invoicing-run/${created.id}`)
        else invoices.refetch()
      },
    }),
  )

  return (
    <>
      <PageTitle>{t('nav.invoicingRun')}</PageTitle>
      <Card title={t('invoices.createDraft')} intro={t('invoices.createDraftIntro')}>
        <form
          className="grid gap-4 sm:grid-cols-3"
          onSubmit={(event) => {
            event.preventDefault()
            create.mutate({ customerId, period })
          }}
        >
          <Field label={t('invoices.customer')}>
            {(id) => (
              <Select
                id={id}
                required
                value={customerId}
                onChange={(event) => setCustomerId(event.target.value)}
              >
                <option value="">{t('invoices.chooseCustomer')}</option>
                {customers.data?.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name} ({customer.customerNumber})
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={`${t('invoices.billingPeriod')}: ${t('common.periodFrom')}`}>
            {(id) => (
              <Input
                id={id}
                type="date"
                required
                value={period.from}
                onChange={(event) => setPeriod({ ...period, from: event.target.value })}
              />
            )}
          </Field>
          <Field label={`${t('invoices.billingPeriod')}: ${t('common.periodTo')}`}>
            {(id) => (
              <Input
                id={id}
                type="date"
                required
                min={period.from}
                value={period.to}
                onChange={(event) => setPeriod({ ...period, to: event.target.value })}
              />
            )}
          </Field>
          <div className="sm:col-span-3">
            <Button type="submit" disabled={create.isPending}>
              {t('invoices.createDraft')}
            </Button>
          </div>
          {create.isError && (
            <div className="sm:col-span-3">
              <Notice tone="error">{failureText(create.error)}</Notice>
            </div>
          )}
          {create.data && create.data.drafts.length > 1 && (
            <div className="sm:col-span-3">
              <Notice tone="warning">
                {t('invoices.severalDraftsCreated', { count: create.data.drafts.length })}
              </Notice>
            </div>
          )}
        </form>
      </Card>
      <Card title={t('invoices.drafts')}>
        <InvoiceList
          invoices={(invoices.data ?? []).filter((invoice) => invoice.state === 'draft')}
          empty={invoices.isPending ? t('app.loading') : t('invoices.noDrafts')}
        />
      </Card>
    </>
  )
}
