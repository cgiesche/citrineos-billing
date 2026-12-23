import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import { type BillingMode, BillingModeField } from '@/components/BillingModeField'
import { Card, Notice } from '@/components/Card'
import { ChargingReceiptList } from '@/components/ChargingReceiptList'
import {
  blankReceiptOnly,
  CostBasisDialog,
  CostBasisSummary,
  type CostBasisView,
  ReceiptOnlyFields,
  receiptOnlyPayload,
} from '@/components/CostBasis'
import { CreateChargingReceipt } from '@/components/CreateChargingReceipt'
import { CustomerDataExport } from '@/components/CustomerDataExport'
import { ArchivedCustomerNotice, CustomerRemoval } from '@/components/CustomerRemoval'
import { DataTable } from '@/components/DataTable'
import { Field } from '@/components/Field'
import { InvoiceList } from '@/components/InvoiceList'
import { PageHeader } from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFormat, usePeriodText } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'
import { CustomerForm } from './Customers.tsx'
import { NotFound } from './NotFound.tsx'

/** A Customer: master data, Assignments, its Invoices and its Charging Receipts. */
export function CustomerDetail() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const customer = useQuery(api.customers.get.queryOptions({ id }, { retry: false }))
  const invoices = useQuery(api.invoices.list.queryOptions({ customerId: id }))
  const receipts = useQuery(api.chargingReceipts.list.queryOptions({ customerId: id }))
  const update = useMutation(api.customers.update.mutationOptions())

  if (customer.isError) return <NotFound />
  if (!customer.data) return <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
  const { data } = customer

  return (
    <>
      <PageHeader
        title={data.name}
        back={{ to: '/customers', label: t('nav.customers') }}
        details={`${t('customers.customerNumber')} ${data.customerNumber} · ${t(`customers.kinds.${data.kind}`)}`}
      />
      <ArchivedCustomerNotice customer={data} />
      <Card title={t('customers.masterData')}>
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
        archived={data.archivedAt !== null}
        defaultBillingMode={data.defaultBillingMode}
        bothPriceKinds={data.bothPriceKinds}
        assignments={data.assignments}
      />
      <InvoiceList
        title={t('invoices.ofCustomer')}
        query={invoices}
        invoices={invoices.data ?? []}
        empty={t('common.none')}
      />
      {(data.assignments.some((assignment) => assignment.billingMode === 'receiptOnly') ||
        receipts.isError ||
        (receipts.data ?? []).length > 0) && (
        <ChargingReceiptList
          title={t('chargingReceipts.ofCustomer')}
          intro={t('chargingReceipts.intro')}
          query={receipts}
          receipts={receipts.data ?? []}
          empty={t('common.none')}
        />
      )}
      <CustomerDataExport customerId={id} />
      <CustomerRemoval customer={data} />
    </>
  )
}

type Assignment = {
  id: string
  validFrom: string
  validTo: string | null
  billingMode: BillingMode
  tariff: { id: string; name: string; archived: boolean } | null
  /** A net Tariff prices it, and the Customer is a private person. */
  netTariffForPrivateCustomer: boolean
  vehicleReference: string
  employerName: string
  employerAddress: string
  /** Of a receipt-only Assignment. */
  costBasis: CostBasisView | null
  ended: boolean
  deletable: boolean
  lastIssuedDay: string | null
  authorization: { id: string; label: string; tokenValue: string }
}

/**
 * The Assignments of the Customer as a table, ended ones greyed. An
 * Assignment gets another period, which is also how it is ended, and is
 * deleted while none of its Transactions is on an issued Invoice. An invoiced
 * one shows its Tariff, a receipt-only one its Cost Basis. Those of an
 * Archived Customer have ended and are only shown.
 */
function Assignments({
  customerId,
  archived,
  defaultBillingMode,
  bothPriceKinds,
  assignments,
}: {
  customerId: string
  /** The Customer is an Archived Customer. */
  archived: boolean
  defaultBillingMode: BillingMode
  /** Its current Assignments resolve to both Price Kinds. */
  bothPriceKinds: boolean
  assignments: Assignment[]
}) {
  const { t } = useTranslation()
  const format = useFormat()
  const periodText = usePeriodText()
  const failureText = useFailureText()
  const authorizations = useQuery(api.authorizations.list.queryOptions())
  const tariffs = useQuery(api.tariffs.list.queryOptions())
  const defaultTariff = tariffs.data?.find((tariff) => tariff.isDefault)
  /** What "no Tariff" means right now: the default, by its name. */
  const defaultLabel = t('assignments.defaultTariff', { name: defaultTariff?.name ?? '…' })
  /** An archived Tariff is offered only to the Assignment that names it already. */
  const offered = (current?: Assignment['tariff']) =>
    (tariffs.data ?? []).filter((tariff) => !tariff.archived || tariff.id === current?.id)
  const tariffName = (tariff: { name: string; archived: boolean }) =>
    tariff.archived ? t('assignments.archivedTariff', { name: tariff.name }) : tariff.name
  const [tariffId, setTariffId] = useState('')
  /** The Assignment whose period the form changes; without one it adds an Assignment. */
  const [editing, setEditing] = useState<Assignment>()
  const [authorizationId, setAuthorizationId] = useState('')
  const [billingMode, setBillingMode] = useState(defaultBillingMode)
  const [validFrom, setValidFrom] = useState('')
  const [validTo, setValidTo] = useState('')
  const [receiptOnly, setReceiptOnly] = useState(blankReceiptOnly)
  /** The receipt-only Assignment whose Cost Basis the dialog shows, by its id. */
  const [costBasisOf, setCostBasisOf] = useState<string>()
  const shown = assignments.find((assignment) => assignment.id === costBasisOf)
  /** The receipt-only Assignment a Charging Receipt Draft is being created for, by its id. */
  const [receiptOf, setReceiptOf] = useState<string>()
  const receipted = assignments.find((assignment) => assignment.id === receiptOf)
  const reset = () => {
    setEditing(undefined)
    setReceiptOnly(blankReceiptOnly)
    setAuthorizationId('')
    setValidFrom('')
    setValidTo('')
    setTariffId('')
  }
  const create = useMutation(api.assignments.create.mutationOptions({ onSuccess: reset }))
  const update = useMutation(api.assignments.update.mutationOptions({ onSuccess: reset }))
  const remove = useMutation(api.assignments.delete.mutationOptions({ onSuccess: reset }))
  const setTariff = useMutation(api.assignments.setTariff.mutationOptions())
  const pending = create.isPending || update.isPending || remove.isPending || setTariff.isPending
  const failure = (editing ? update.error : create.error) ?? remove.error ?? setTariff.error
  const forget = () => {
    create.reset()
    update.reset()
    remove.reset()
    setTariff.reset()
  }

  /** The Assignments in force or to come that a net Tariff prices for a private Customer. */
  const netForPrivate = assignments
    .filter((assignment) => assignment.netTariffForPrivateCustomer && !assignment.ended)
    .map((assignment) => assignment.authorization.label)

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
    <>
      <DataTable
        title={t('assignments.title')}
        intro={t('assignments.intro')}
        empty={t('assignments.empty')}
        columns={[
          { label: t('assignments.authorization') },
          { label: t('assignments.token') },
          { label: t('assignments.period') },
          { label: t('assignments.billingMode') },
          { label: t('assignments.tariffOrCostBasis') },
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
            assignment.costBasis ? (
              <CostBasisSummary key="costBasis" costBasis={assignment.costBasis} />
            ) : (
              <Select
                key="tariff"
                aria-label={t('assignments.tariff')}
                className="h-8 w-auto max-w-56"
                disabled={pending || archived}
                value={assignment.tariff?.id ?? ''}
                onChange={(event) => {
                  forget()
                  setTariff.mutate({ id: assignment.id, tariffId: event.target.value || null })
                }}
              >
                <option value="">{defaultLabel}</option>
                {offered(assignment.tariff).map((tariff) => (
                  <option key={tariff.id} value={tariff.id}>
                    {tariffName(tariff)}
                  </option>
                ))}
              </Select>
            ),
          ],
          menu: archived
            ? undefined
            : {
                of: assignment.authorization.label,
                items: [
                  ...(assignment.costBasis
                    ? [
                        {
                          label: t('chargingReceipts.create'),
                          disabled: pending,
                          onSelect: () => setReceiptOf(assignment.id),
                        },
                        {
                          label: t('costBasis.change'),
                          disabled: pending,
                          onSelect: () => setCostBasisOf(assignment.id),
                        },
                      ]
                    : []),
                  {
                    label: t('assignments.change'),
                    disabled: pending,
                    onSelect: () => edit(assignment),
                  },
                  ...(assignment.deletable
                    ? [
                        {
                          label: t('common.delete'),
                          destructive: true,
                          disabled: pending,
                          onSelect: () => {
                            forget()
                            remove.mutate({ id: assignment.id })
                          },
                        },
                      ]
                    : []),
                ],
              },
        }))}
        footer={
          assignments.length > 0 && (
            <p className="text-xs text-muted-foreground">{t('assignments.tariffHint')}</p>
          )
        }
      >
        {netForPrivate.length > 0 && (
          <Notice tone="warning">
            {t('assignments.netTariffForPrivateCustomer', { labels: netForPrivate.join(', ') })}
          </Notice>
        )}
        {bothPriceKinds && <Notice tone="warning">{t('assignments.bothPriceKinds')}</Notice>}
      </DataTable>

      {!archived && (
        <Card
          title={
            editing
              ? t('assignments.edit', { label: editing.authorization.label })
              : t('assignments.add')
          }
          intro={editing && t('assignments.editIntro')}
        >
          {editing?.lastIssuedDay && (
            <div className="mb-4">
              <Notice tone="warning">
                {t('assignments.earliestEnd', { day: format.day(editing.lastIssuedDay) })}
              </Notice>
            </div>
          )}
          {!editing && authorizations.data?.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('assignments.noAuthorizations')}</p>
          ) : (
            <form
              className="grid gap-4 sm:grid-cols-2"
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
                    ...(billingMode === 'receiptOnly'
                      ? receiptOnlyPayload(receiptOnly)
                      : { tariffId: tariffId || null }),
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
              {!editing && billingMode === 'receiptOnly' && (
                <ReceiptOnlyFields value={receiptOnly} onChange={setReceiptOnly} />
              )}
              {!editing && billingMode === 'invoiced' && (
                <Field label={t('assignments.tariff')}>
                  {(id) => (
                    <Select
                      id={id}
                      value={tariffId}
                      onChange={(event) => setTariffId(event.target.value)}
                    >
                      <option value="">{defaultLabel}</option>
                      {offered().map((tariff) => (
                        <option key={tariff.id} value={tariff.id}>
                          {tariff.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              )}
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
      )}
      {shown?.costBasis && (
        <CostBasisDialog
          // The dialog starts over with what a change left behind.
          key={JSON.stringify(shown.costBasis.methods)}
          assignment={{ ...shown, costBasis: shown.costBasis }}
          onClose={() => setCostBasisOf(undefined)}
        />
      )}
      {receipted && (
        <CreateChargingReceipt assignment={receipted} onClose={() => setReceiptOf(undefined)} />
      )}
    </>
  )
}
