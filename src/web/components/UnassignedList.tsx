import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { type BillingMode, BillingModeField } from '@/components/BillingModeField'
import { blankReceiptOnly, ReceiptOnlyFields, receiptOnlyPayload } from '@/components/CostBasis'
import { DataTable } from '@/components/DataTable'
import { Dialog, DialogText, FormDialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { PeriodFields } from '@/components/PeriodFields'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'

type Authorization = {
  id: string
  label: string
  tokenValue: string
  firstTransactionDay: string | null
}

type Group = {
  authorization: Authorization | null
  rawToken: string | null
  transactionCount: number
}

/** The Unassigned Transactions without an Authorization that share a raw token, or have none. */
type TokenGroup = { rawToken: string | null; transactionCount: number }

/**
 * The Unassigned list: the Unassigned Transactions grouped by Authorization,
 * each group with "assign" and "exempt"; and those without an Authorization
 * grouped by raw token, which can only be dismissed.
 */
export function UnassignedList() {
  const { t } = useTranslation()
  const format = useFormat()
  const groups = useQuery(api.transactions.unassigned.queryOptions())
  const [acting, setActing] = useState<{ act: 'assign' | 'exempt'; on: Authorization }>()
  const [dismissing, setDismissing] = useState<TokenGroup>()
  const close = () => setActing(undefined)

  const identityCells = ({ authorization, rawToken }: Group) =>
    authorization
      ? [
          <Link
            key="label"
            to={`/authorizations/${authorization.id}`}
            className="font-medium underline"
          >
            {authorization.label}
          </Link>,
          authorization.tokenValue,
        ]
      : [
          <span key="label" className="text-muted-foreground">
            {t('unassigned.withoutAuthorization')}
          </span>,
          rawToken ?? t('unassigned.noRawToken'),
        ]

  return (
    <>
      <DataTable
        title={t('unassigned.title')}
        intro={t('unassigned.intro')}
        query={groups}
        empty={t('unassigned.empty')}
        columns={[
          { label: t('authorizations.label') },
          { label: t('authorizations.token') },
          { label: t('unassigned.count'), align: 'right' },
          { label: t('unassigned.totalKwh'), align: 'right' },
          { label: t('unassigned.firstUse') },
          { label: t('unassigned.lastUse') },
          { label: t('unassigned.assign') },
        ]}
        rows={(groups.data ?? []).map((group) => {
          const { authorization } = group
          return {
            key: authorization ? authorization.id : JSON.stringify(['token', group.rawToken]),
            cells: [
              ...identityCells(group),
              group.transactionCount,
              format.kwh(group.totalKwh),
              format.time(group.firstUse),
              format.time(group.lastUse),
              authorization ? (
                <Button
                  key="assign"
                  variant="outline"
                  size="sm"
                  onClick={() => setActing({ act: 'assign', on: authorization })}
                >
                  {t('unassigned.assign')}
                </Button>
              ) : (
                ''
              ),
            ],
            menu: authorization
              ? {
                  of: authorization.label,
                  items: [
                    {
                      label: t('unassigned.exempt'),
                      onSelect: () => setActing({ act: 'exempt', on: authorization }),
                    },
                  ],
                }
              : {
                  of: group.rawToken ?? t('unassigned.noRawToken'),
                  items: [
                    { label: t('transactions.dismiss'), onSelect: () => setDismissing(group) },
                  ],
                },
          }
        })}
        footer={
          groups.data?.some((group) => !group.authorization) && (
            <p className="text-xs text-muted-foreground">
              {t('unassigned.withoutAuthorizationHint')}
            </p>
          )
        }
      />
      {acting?.act === 'assign' && <AssignDialog authorization={acting.on} onClose={close} />}
      {acting?.act === 'exempt' && <ExemptDialog authorization={acting.on} onClose={close} />}
      {dismissing && (
        <DismissGroupDialog group={dismissing} onClose={() => setDismissing(undefined)} />
      )}
    </>
  )
}

/** Dismisses the Unassigned Transactions without an Authorization of one raw token, with one reason. */
function DismissGroupDialog({ group, onClose }: { group: TokenGroup; onClose: () => void }) {
  const { t } = useTranslation()
  const [reason, setReason] = useState('')
  const dismiss = useMutation(
    api.transactions.dismissWithoutAuthorization.mutationOptions({ onSuccess: onClose }),
  )

  return (
    <FormDialog
      title={t('unassigned.dismissGroupTitle')}
      submitLabel={t('transactions.dismiss')}
      pending={dismiss.isPending}
      error={dismiss.error}
      onClose={onClose}
      onSubmit={() => {
        dismiss.mutate({ rawToken: group.rawToken, reason })
      }}
    >
      <DialogText>
        {t('unassigned.dismissGroupIntro', {
          count: group.transactionCount,
          token: group.rawToken ?? t('unassigned.noRawToken'),
        })}
      </DialogText>
      <Field label={t('transactions.dismissReason')} className="sm:col-span-2">
        {(id) => (
          <Input
            id={id}
            required
            pattern=".*\S.*"
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        )}
      </Field>
    </FormDialog>
  )
}

/**
 * Assigns the Authorization to a Customer, by default from the day of its
 * first Transaction, and edits its Label on the way.
 */
function AssignDialog({
  authorization,
  onClose,
}: {
  authorization: Authorization
  onClose: () => void
}) {
  const { t } = useTranslation()
  const customers = useQuery(api.customers.list.queryOptions())
  const [customerId, setCustomerId] = useState('')
  const [billingMode, setBillingMode] = useState<BillingMode>('invoiced')
  const [receiptOnly, setReceiptOnly] = useState(blankReceiptOnly)
  const [label, setLabel] = useState(authorization.label)
  const [period, setPeriod] = useState({
    validFrom: authorization.firstTransactionDay ?? '',
    validTo: '',
  })
  const assign = useMutation(api.assignments.create.mutationOptions({ onSuccess: onClose }))

  /** A Customer brings the Billing Mode its new Assignments start with. */
  const choose = (next: string) => {
    setCustomerId(next)
    const chosen = customers.data?.find((customer) => customer.id === next)
    if (chosen) setBillingMode(chosen.defaultBillingMode)
  }

  const title = t('unassigned.assignTitle', { label: authorization.label })
  if (customers.data?.length === 0) {
    return (
      <Dialog title={title} onClose={onClose}>
        <p className="mb-4 text-sm text-muted-foreground">{t('unassigned.noCustomers')}</p>
        <Button variant="outline" onClick={onClose}>
          {t('common.cancel')}
        </Button>
      </Dialog>
    )
  }
  return (
    <FormDialog
      title={title}
      submitLabel={t('unassigned.assign')}
      pending={assign.isPending}
      error={assign.error}
      onClose={onClose}
      onSubmit={() =>
        assign.mutate({
          customerId,
          authorizationId: authorization.id,
          validFrom: period.validFrom,
          validTo: period.validTo || null,
          billingMode,
          // The Label as shown is only written when it was changed.
          label: label.trim() === authorization.label ? undefined : label,
          ...(billingMode === 'receiptOnly' ? receiptOnlyPayload(receiptOnly) : {}),
        })
      }
    >
      <Field label={t('assignments.customer')}>
        {(id) => (
          <Select
            id={id}
            required
            value={customerId}
            onChange={(event) => choose(event.target.value)}
          >
            <option value="">{t('assignments.chooseCustomer')}</option>
            {customers.data?.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name} ({customer.customerNumber})
              </option>
            ))}
          </Select>
        )}
      </Field>
      <BillingModeField value={billingMode} onChange={setBillingMode} fixedAfterwards />
      {billingMode === 'receiptOnly' && (
        <ReceiptOnlyFields value={receiptOnly} onChange={setReceiptOnly} />
      )}
      <Field label={t('assignments.label')} className="sm:col-span-2">
        {(id) => (
          <Input
            id={id}
            value={label}
            maxLength={200}
            onChange={(event) => setLabel(event.target.value)}
          />
        )}
      </Field>
      <PeriodFields
        fromLabel={t('assignments.validFrom')}
        toLabel={t('assignments.validTo')}
        fromHint={t('assignments.firstTransactionHint')}
        from={period.validFrom}
        to={period.validTo}
        openEnded
        onChange={({ from, to }) => setPeriod({ validFrom: from, validTo: to })}
      />
    </FormDialog>
  )
}

/** Exempts the Authorization, by default from the day of its first Transaction, open-ended. */
function ExemptDialog({
  authorization,
  onClose,
}: {
  authorization: Authorization
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [period, setPeriod] = useState({
    validFrom: authorization.firstTransactionDay ?? '',
    validTo: '',
  })
  const exempt = useMutation(api.exemptions.create.mutationOptions({ onSuccess: onClose }))

  return (
    <FormDialog
      title={t('unassigned.exemptTitle', { label: authorization.label })}
      submitLabel={t('unassigned.exempt')}
      pending={exempt.isPending}
      error={exempt.error}
      onClose={onClose}
      onSubmit={() => {
        exempt.mutate({
          authorizationId: authorization.id,
          validFrom: period.validFrom,
          validTo: period.validTo || null,
        })
      }}
    >
      <DialogText>{t('exemptions.intro')}</DialogText>
      <PeriodFields
        fromLabel={t('exemptions.validFrom')}
        toLabel={t('exemptions.validTo')}
        from={period.validFrom}
        to={period.validTo}
        openEnded
        onChange={({ from, to }) => setPeriod({ validFrom: from, validTo: to })}
      />
    </FormDialog>
  )
}
