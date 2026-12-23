import { useMutation } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import {
  type Assignment,
  TariffField,
  useAssignmentActs,
  useTariffs,
} from '@/components/AssignmentActs'
import { AuthorizationPicker, type PickedAuthorization } from '@/components/AuthorizationPicker'
import { type BillingMode, BillingModeField } from '@/components/BillingModeField'
import { Notice } from '@/components/Card'
import {
  blankReceiptOnly,
  CostBasisSummary,
  ReceiptOnlyFields,
  receiptOnlyPayload,
} from '@/components/CostBasis'
import { CreateChargingReceipt } from '@/components/CreateChargingReceipt'
import { DataTable } from '@/components/DataTable'
import { FormDialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { usePeriodText } from '@/lib/format'

/** Says what the Price Kinds of the current Assignments of a Customer mean for its Invoices. */
export function PriceKindNotices({
  bothPriceKinds,
  assignments,
}: {
  bothPriceKinds: boolean
  assignments: Assignment[]
}) {
  const { t } = useTranslation()
  /** The Assignments in force or to come that a net Tariff prices for a private Customer. */
  const netForPrivate = assignments
    .filter((assignment) => assignment.netTariffForPrivateCustomer && !assignment.ended)
    .map((assignment) => assignment.authorization.label)
  return (
    <>
      {netForPrivate.length > 0 && (
        <Notice tone="warning">
          {t('assignments.netTariffForPrivateCustomer', { labels: netForPrivate.join(', ') })}
        </Notice>
      )}
      {bothPriceKinds && <Notice tone="warning">{t('assignments.bothPriceKinds')}</Notice>}
    </>
  )
}

/**
 * The Assignments of a Customer as a table, the ended ones greyed at its end.
 * Each leads to its page. Those of an Archived Customer have ended and are
 * only shown.
 */
export function Assignments({
  customer,
}: {
  customer: {
    id: string
    archivedAt: string | null
    defaultBillingMode: BillingMode
    bothPriceKinds: boolean
    assignments: Assignment[]
  }
}) {
  const { t } = useTranslation()
  const periodText = usePeriodText()
  const { nameOf } = useTariffs()
  const { itemsOf, dialog } = useAssignmentActs()
  const [adding, setAdding] = useState(false)
  /** The receipt-only Assignment a Charging Receipt Draft is being created for. */
  const [receiptOf, setReceiptOf] = useState<Assignment>()
  const archived = customer.archivedAt !== null
  return (
    <>
      <DataTable
        title={t('assignments.title')}
        intro={t('assignments.intro')}
        empty={t('assignments.empty')}
        action={
          !archived && (
            <Button size="sm" onClick={() => setAdding(true)}>
              <Plus /> {t('assignments.add')}
            </Button>
          )
        }
        columns={[
          { label: t('assignments.authorization') },
          { label: t('assignments.token') },
          { label: t('assignments.period') },
          { label: t('assignments.billingMode') },
          { label: t('assignments.tariffOrCostBasis') },
        ]}
        rows={customer.assignments
          .toSorted((a, b) => Number(a.ended) - Number(b.ended))
          .map((assignment) => ({
            key: assignment.id,
            muted: assignment.ended,
            cells: [
              <Link
                key="label"
                to={`/customers/${customer.id}/assignments/${assignment.id}`}
                className="font-medium underline"
              >
                {assignment.authorization.label}
              </Link>,
              assignment.authorization.tokenValue,
              periodText(assignment),
              t(`assignments.billingModes.${assignment.billingMode}`),
              assignment.costBasis ? (
                <CostBasisSummary key="costBasis" costBasis={assignment.costBasis} />
              ) : (
                nameOf(assignment.tariff)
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
                            onSelect: () => setReceiptOf(assignment),
                          },
                        ]
                      : []),
                    ...itemsOf(assignment),
                  ],
                },
          }))}
      >
        <PriceKindNotices
          bothPriceKinds={customer.bothPriceKinds}
          assignments={customer.assignments}
        />
      </DataTable>
      {adding && <AssignDialog customer={customer} onClose={() => setAdding(false)} />}
      {receiptOf && (
        <CreateChargingReceipt assignment={receiptOf} onClose={() => setReceiptOf(undefined)} />
      )}
      {dialog}
    </>
  )
}

/**
 * Assigns an Authorization to the Customer, by default from the day of its
 * first Transaction.
 */
function AssignDialog({
  customer,
  onClose,
}: {
  customer: { id: string; defaultBillingMode: BillingMode }
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [authorization, setAuthorization] = useState<PickedAuthorization>()
  const [billingMode, setBillingMode] = useState(customer.defaultBillingMode)
  const [validFrom, setValidFrom] = useState('')
  const [validTo, setValidTo] = useState('')
  const [tariffId, setTariffId] = useState('')
  const [receiptOnly, setReceiptOnly] = useState(blankReceiptOnly)
  const create = useMutation(api.assignments.create.mutationOptions({ onSuccess: onClose }))
  return (
    <FormDialog
      title={t('assignments.add')}
      submitLabel={t('assignments.add')}
      pending={create.isPending}
      error={create.error}
      onClose={onClose}
      onSubmit={() =>
        authorization &&
        create.mutate({
          customerId: customer.id,
          authorizationId: authorization.id,
          billingMode,
          validFrom: validFrom || undefined,
          validTo: validTo || null,
          ...(billingMode === 'receiptOnly'
            ? receiptOnlyPayload(receiptOnly)
            : { tariffId: tariffId || null }),
        })
      }
    >
      <AuthorizationPicker
        value={authorization}
        onChange={(picked) => {
          setAuthorization(picked)
          setValidFrom(picked.firstTransactionDay ?? '')
        }}
      />
      <Field label={t('assignments.validFrom')} hint={t('assignments.firstTransactionHint')}>
        {(id) => (
          <Input
            id={id}
            type="date"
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
            min={validFrom || undefined}
            onChange={(event) => setValidTo(event.target.value)}
          />
        )}
      </Field>
      <BillingModeField value={billingMode} onChange={setBillingMode} fixedAfterwards />
      {billingMode === 'invoiced' ? (
        <TariffField value={tariffId} onChange={setTariffId} />
      ) : (
        <>
          <div />
          <ReceiptOnlyFields value={receiptOnly} onChange={setReceiptOnly} />
        </>
      )}
    </FormDialog>
  )
}
