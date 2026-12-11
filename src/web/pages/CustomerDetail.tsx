import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { BillingModeField } from '@/components/BillingModeField'
import { Card, Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { Field } from '@/components/Field'
import { InvoiceList } from '@/components/InvoiceList'
import { PageTitle } from '@/components/PageTitle'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFormat, usePeriodText } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'
import { CustomerForm } from './Customers.tsx'
import { NotFound } from './NotFound.tsx'

/** A Customer: master data, Assignments and its Invoices. */
export function CustomerDetail() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const customer = useQuery(api.customers.get.queryOptions({ id }, { retry: false }))
  const invoices = useQuery(api.invoices.list.queryOptions({ customerId: id }))
  const update = useMutation(api.customers.update.mutationOptions())

  if (customer.isError) return <NotFound />
  if (!customer.data) return <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
  const { data } = customer

  return (
    <>
      <PageTitle>{data.name}</PageTitle>
      <Card title={t('customers.masterData')}>
        <p className="mb-4 text-sm">
          <span className="text-muted-foreground">{t('customers.customerNumber')}: </span>
          <span className="font-medium">{data.customerNumber}</span>
        </p>
        <CustomerForm
          key={data.id}
          initial={data}
          submitLabel={t('common.save')}
          pending={update.isPending}
          error={update.error}
          saved={update.isSuccess}
          onSubmit={(next) => update.mutate({ id, ...next })}
        />
      </Card>
      <Assignments
        customerId={id}
        defaultBillingMode={data.defaultBillingMode}
        assignments={data.assignments}
      />
      <Card title={t('invoices.ofCustomer')}>
        <InvoiceList invoices={invoices.data ?? []} empty={t('common.none')} />
      </Card>
    </>
  )
}

type Assignment = {
  id: string
  validFrom: string
  validTo: string | null
  billingMode: 'invoiced'
  tariffName: string
  ended: boolean
  deletable: boolean
  lastIssuedDay: string | null
  authorization: { id: string; label: string; tokenValue: string }
}

/**
 * The Assignments of the Customer as a table, ended ones greyed. An
 * Assignment gets another period, which is also how it is ended, and is
 * deleted while none of its Transactions is on an issued Invoice.
 */
function Assignments({
  customerId,
  defaultBillingMode,
  assignments,
}: {
  customerId: string
  defaultBillingMode: 'invoiced'
  assignments: Assignment[]
}) {
  const { t } = useTranslation()
  const format = useFormat()
  const periodText = usePeriodText()
  const failureText = useFailureText()
  const authorizations = useQuery(api.authorizations.list.queryOptions())
  /** The Assignment whose period the form changes; without one it adds an Assignment. */
  const [editing, setEditing] = useState<Assignment>()
  const [authorizationId, setAuthorizationId] = useState('')
  const [billingMode, setBillingMode] = useState(defaultBillingMode)
  const [validFrom, setValidFrom] = useState('')
  const [validTo, setValidTo] = useState('')
  const reset = () => {
    setEditing(undefined)
    setAuthorizationId('')
    setValidFrom('')
    setValidTo('')
  }
  const create = useMutation(api.assignments.create.mutationOptions({ onSuccess: reset }))
  const update = useMutation(api.assignments.update.mutationOptions({ onSuccess: reset }))
  const remove = useMutation(api.assignments.delete.mutationOptions({ onSuccess: reset }))
  const pending = create.isPending || update.isPending || remove.isPending
  const failure = (editing ? update.error : create.error) ?? remove.error
  const forget = () => {
    create.reset()
    update.reset()
    remove.reset()
  }

  /** Choosing an Authorization proposes the day of its first Transaction. */
  const choose = (next: string) => {
    setAuthorizationId(next)
    const chosen = authorizations.data?.find((authorization) => authorization.id === next)
    setValidFrom(chosen?.firstTransactionDay ?? '')
  }
  const edit = (assignment: Assignment) => {
    forget()
    setEditing(assignment)
    setValidFrom(assignment.validFrom)
    setValidTo(assignment.validTo ?? '')
  }

  return (
    <Card title={t('assignments.title')} intro={t('assignments.intro')}>
      <DataTable
        empty={t('assignments.empty')}
        columns={[
          { label: t('assignments.authorization') },
          { label: t('assignments.token') },
          { label: t('assignments.period') },
          { label: t('assignments.billingMode') },
          { label: t('assignments.tariff') },
          { label: '' },
        ]}
        rows={assignments.map((assignment) => ({
          key: assignment.id,
          muted: assignment.ended,
          cells: [
            <Link
              key="label"
              to={`/authorizations/${assignment.authorization.id}`}
              className="underline"
            >
              {assignment.authorization.label}
            </Link>,
            assignment.authorization.tokenValue,
            periodText(assignment),
            t(`assignments.billingModes.${assignment.billingMode}`),
            assignment.tariffName,
            <span key="actions" className="inline-flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={pending}
                onClick={() => edit(assignment)}
              >
                {t('assignments.change')}
              </Button>
              {assignment.deletable && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  onClick={() => {
                    forget()
                    remove.mutate({ id: assignment.id })
                  }}
                >
                  {t('common.delete')}
                </Button>
              )}
            </span>,
          ],
        }))}
      />

      <h3 className="mb-1 mt-6 text-sm font-semibold">
        {editing
          ? t('assignments.edit', { label: editing.authorization.label })
          : t('assignments.add')}
      </h3>
      {editing && (
        <p className="mb-3 text-sm text-muted-foreground">{t('assignments.editIntro')}</p>
      )}
      {editing?.lastIssuedDay && (
        <div className="mb-3">
          <Notice tone="warning">
            {t('assignments.earliestEnd', { day: format.day(editing.lastIssuedDay) })}
          </Notice>
        </div>
      )}
      {!editing && authorizations.data?.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('assignments.noAuthorizations')}</p>
      ) : (
        <form
          className="mt-3 grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault()
            remove.reset()
            if (editing) {
              update.mutate({ id: editing.id, validFrom, validTo: validTo || null })
            } else {
              create.mutate({
                customerId,
                authorizationId,
                billingMode,
                validFrom: validFrom || undefined,
                validTo: validTo || null,
              })
            }
          }}
        >
          {!editing && (
            <>
              <Field label={t('assignments.authorization')}>
                {(id) => (
                  <Select
                    id={id}
                    required
                    value={authorizationId}
                    onChange={(event) => choose(event.target.value)}
                  >
                    <option value="">{t('assignments.choose')}</option>
                    {authorizations.data?.map((authorization) => (
                      <option key={authorization.id} value={authorization.id}>
                        {authorization.label === authorization.tokenValue
                          ? authorization.tokenValue
                          : `${authorization.label} (${authorization.tokenValue})`}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <BillingModeField value={billingMode} onChange={setBillingMode} fixedAfterwards />
            </>
          )}
          <Field
            label={t('assignments.validFrom')}
            hint={editing ? undefined : t('assignments.firstTransactionHint')}
          >
            {(id) => (
              <Input
                id={id}
                type="date"
                required={editing !== undefined}
                value={validFrom}
                onChange={(event) => setValidFrom(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('assignments.validTo')}>
            {(id) => (
              <Input
                id={id}
                type="date"
                value={validTo}
                min={editing?.lastIssuedDay ?? (validFrom || undefined)}
                onChange={(event) => setValidTo(event.target.value)}
              />
            )}
          </Field>
          <div className="flex gap-2 sm:col-span-2">
            <Button type="submit" disabled={pending}>
              {editing ? t('common.save') : t('assignments.add')}
            </Button>
            {editing && (
              <Button type="button" variant="outline" disabled={pending} onClick={reset}>
                {t('common.cancel')}
              </Button>
            )}
          </div>
          {failure && (
            <div className="sm:col-span-2">
              <Notice tone="error">{failureText(failure)}</Notice>
            </div>
          )}
        </form>
      )}
    </Card>
  )
}
