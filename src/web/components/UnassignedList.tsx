import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { type BillingMode, BillingModeField } from '@/components/BillingModeField'
import { Card, Notice } from '@/components/Card'
import { blankReceiptOnly, ReceiptOnlyFields, receiptOnlyPayload } from '@/components/CostBasis'
import { DataTable } from '@/components/DataTable'
import { Dialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'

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
    <Card title={t('unassigned.title')} intro={t('unassigned.intro')}>
      <DataTable
        empty={groups.isPending ? t('app.loading') : t('unassigned.empty')}
        columns={[
          { label: t('authorizations.label') },
          { label: t('authorizations.token') },
          { label: t('unassigned.count'), align: 'right' },
          { label: t('unassigned.totalKwh'), align: 'right' },
          { label: t('unassigned.firstUse') },
          { label: t('unassigned.lastUse') },
          { label: '' },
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
                <span key="actions" className="inline-flex gap-2">
                  <Button size="sm" onClick={() => setActing({ act: 'assign', on: authorization })}>
                    {t('unassigned.assign')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setActing({ act: 'exempt', on: authorization })}
                  >
                    {t('unassigned.exempt')}
                  </Button>
                </span>
              ) : (
                <Button
                  key="dismiss"
                  variant="outline"
                  size="sm"
                  onClick={() => setDismissing(group)}
                >
                  {t('transactions.dismiss')}
                </Button>
              ),
            ],
          }
        })}
      />
      {groups.data?.some((group) => !group.authorization) && (
        <p className="mt-4 text-xs text-muted-foreground">
          {t('unassigned.withoutAuthorizationHint')}
        </p>
      )}
      {acting?.act === 'assign' && <AssignDialog authorization={acting.on} onClose={close} />}
      {acting?.act === 'exempt' && <ExemptDialog authorization={acting.on} onClose={close} />}
      {dismissing && (
        <DismissGroupDialog group={dismissing} onClose={() => setDismissing(undefined)} />
      )}
    </Card>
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
    <Dialog title={t('unassigned.dismissGroupTitle')} onClose={onClose}>
      <p className="mb-4 text-sm text-muted-foreground">
        {t('unassigned.dismissGroupIntro', {
          count: group.transactionCount,
          token: group.rawToken ?? t('unassigned.noRawToken'),
        })}
      </p>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          dismiss.mutate({ rawToken: group.rawToken, reason })
        }}
      >
        <Field label={t('transactions.dismissReason')}>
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
        <DialogActions
          submitLabel={t('transactions.dismiss')}
          pending={dismiss.isPending}
          error={dismiss.error}
          onClose={onClose}
        />
      </form>
    </Dialog>
  )
}

function PeriodFields({
  fromLabel,
  toLabel,
  fromHint,
  validFrom,
  validTo,
  onChange,
}: {
  fromLabel: string
  toLabel: string
  fromHint?: string
  validFrom: string
  validTo: string
  onChange: (period: { validFrom: string; validTo: string }) => void
}) {
  return (
    <>
      <Field label={fromLabel} hint={fromHint}>
        {(id) => (
          <Input
            id={id}
            type="date"
            required
            value={validFrom}
            onChange={(event) => onChange({ validFrom: event.target.value, validTo })}
          />
        )}
      </Field>
      <Field label={toLabel}>
        {(id) => (
          <Input
            id={id}
            type="date"
            value={validTo}
            min={validFrom || undefined}
            onChange={(event) => onChange({ validFrom, validTo: event.target.value })}
          />
        )}
      </Field>
    </>
  )
}

function DialogActions({
  submitLabel,
  pending,
  error,
  onClose,
}: {
  submitLabel: string
  pending: boolean
  error: unknown
  onClose: () => void
}) {
  const { t } = useTranslation()
  const failureText = useFailureText()
  return (
    <>
      <div className="flex gap-2 sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {submitLabel}
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
          {t('common.cancel')}
        </Button>
      </div>
      {error ? (
        <div className="sm:col-span-2">
          <Notice tone="error">{failureText(error)}</Notice>
        </div>
      ) : null}
    </>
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

  return (
    <Dialog title={t('unassigned.assignTitle', { label: authorization.label })} onClose={onClose}>
      {customers.data?.length === 0 ? (
        <>
          <p className="mb-4 text-sm text-muted-foreground">{t('unassigned.noCustomers')}</p>
          <Button variant="outline" onClick={onClose}>
            {t('common.cancel')}
          </Button>
        </>
      ) : (
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault()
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
          }}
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
            {...period}
            onChange={setPeriod}
          />
          <DialogActions
            submitLabel={t('unassigned.assign')}
            pending={assign.isPending}
            error={assign.error}
            onClose={onClose}
          />
        </form>
      )}
    </Dialog>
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
    <Dialog title={t('unassigned.exemptTitle', { label: authorization.label })} onClose={onClose}>
      <p className="mb-4 text-sm text-muted-foreground">{t('exemptions.intro')}</p>
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault()
          exempt.mutate({
            authorizationId: authorization.id,
            validFrom: period.validFrom,
            validTo: period.validTo || null,
          })
        }}
      >
        <PeriodFields
          fromLabel={t('exemptions.validFrom')}
          toLabel={t('exemptions.validTo')}
          {...period}
          onChange={setPeriod}
        />
        <DialogActions
          submitLabel={t('unassigned.exempt')}
          pending={exempt.isPending}
          error={exempt.error}
          onClose={onClose}
        />
      </form>
    </Dialog>
  )
}
