import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { Badge } from '@/components/Badge'
import { Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { ConfirmDialog, DialogText, FormDialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { StationOfLine } from '@/components/StationOfLine'
import { useSyncNow } from '@/components/SyncStatus'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'
import { type TransactionCondition, transactionConditions } from '../../shared/conditions.ts'

/**
 * The conditions in which a Transaction can be dismissed: on no issued Invoice
 * and not dismissed yet. Dismissing one on a Draft takes its line away.
 */
const dismissable: readonly TransactionCondition[] = [
  'onDraft',
  'zeroQuantity',
  'held',
  'unassigned',
  'exempt',
  'notPriceable',
  'uninvoiced',
  'unreceipted',
  'ofArchivedCustomer',
]

/**
 * The copied Transactions with the condition each is in, filtered by
 * condition, with "dismiss", "restore" and "release"; and the button that
 * syncs. A held or released Transaction says what puts its quantity in doubt.
 * A Transaction of an Archived Customer has two options: restore the
 * Customer, or dismiss the Transaction. A link can name the condition to show.
 * Nothing here enters or edits a quantity.
 */
export function Transactions() {
  const { t } = useTranslation()
  const format = useFormat()
  const failureText = useFailureText()
  const [searchParams] = useSearchParams()
  const [condition, setCondition] = useState<TransactionCondition | undefined>(() =>
    transactionConditions.find((each) => each === searchParams.get('condition')),
  )
  const transactions = useQuery(
    api.transactions.list.queryOptions(condition ? { condition } : undefined, {
      placeholderData: keepPreviousData,
    }),
  )
  const sync = useSyncNow()
  const restore = useMutation(api.transactions.restore.mutationOptions())
  const restoreCustomer = useMutation(api.customers.restore.mutationOptions())
  const [dismissing, setDismissing] = useState<string>()
  const [releasing, setReleasing] = useState<{ id: string; quantityWh: number }>()

  const shows = (each: TransactionCondition) =>
    transactions.data?.some((transaction) => transaction.condition === each)
  const hints = [
    shows('notPriceable') && ('notPriceableHint' as const),
    shows('ofArchivedCustomer') && ('ofArchivedCustomerHint' as const),
    shows('held') && ('heldHint' as const),
  ].filter((hint) => hint !== false && hint !== undefined)
  const menuOf = (transaction: {
    id: string
    startedAt: string
    condition: TransactionCondition
  }) => {
    const item =
      transaction.condition === 'dismissed'
        ? {
            label: t('transactions.restore'),
            disabled: restore.isPending,
            onSelect: () => restore.mutate({ id: transaction.id }),
          }
        : dismissable.includes(transaction.condition)
          ? { label: t('transactions.dismiss'), onSelect: () => setDismissing(transaction.id) }
          : undefined
    return item && { of: format.time(transaction.startedAt), items: [item] }
  }

  return (
    <>
      <PageHeader title={t('nav.transactions')}>
        <Button variant="outline" onClick={() => sync.mutate()} disabled={sync.isPending}>
          <RefreshCw className={sync.isPending ? 'animate-spin' : undefined} />
          {sync.isPending ? t('sync.running') : t('sync.run')}
        </Button>
      </PageHeader>
      <div className="mb-5 space-y-2 empty:hidden">
        {sync.isError && <Notice tone="error">{failureText(sync.error)}</Notice>}
        {sync.isSuccess && (
          <Notice tone="success">
            {t('sync.done', {
              count: sync.data.transactions,
              authorizations: sync.data.authorizations,
              stations: sync.data.stations,
            })}
          </Notice>
        )}
        {restore.isError && <Notice tone="error">{failureText(restore.error)}</Notice>}
        {restoreCustomer.isError && (
          <Notice tone="error">{failureText(restoreCustomer.error)}</Notice>
        )}
      </div>
      <DataTable
        title={t('nav.transactions')}
        intro={t('transactions.intro')}
        query={transactions}
        filters={
          <Field label={t('transactions.condition')} className="w-full max-w-xs">
            {(id) => (
              <Select
                id={id}
                value={condition ?? ''}
                onChange={(event) =>
                  setCondition(
                    (event.target.value || undefined) as TransactionCondition | undefined,
                  )
                }
              >
                <option value="">{t('transactions.allConditions')}</option>
                {transactionConditions.map((each) => (
                  <option key={each} value={each}>
                    {t(`transactions.conditions.${each}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        }
        empty={t('transactions.empty')}
        narrowed={
          condition && {
            empty: t('transactions.emptyFilter'),
            onReset: () => setCondition(undefined),
          }
        }
        columns={[
          { label: t('transactions.start') },
          { label: t('transactions.end') },
          { label: t('transactions.station') },
          { label: t('transactions.authorization') },
          { label: t('transactions.customer') },
          { label: t('transactions.meterStart'), align: 'right' },
          { label: t('transactions.meterStop'), align: 'right' },
          { label: t('transactions.quantity'), align: 'right' },
          { label: t('transactions.condition') },
        ]}
        rows={(transactions.data ?? []).map((transaction) => ({
          key: transaction.id,
          muted: transaction.condition === 'dismissed',
          cells: [
            format.time(transaction.startedAt),
            transaction.endedAt ? format.time(transaction.endedAt) : '–',
            <StationOfLine key="station" line={transaction} />,
            transaction.label ?? transaction.rawToken ?? t('transactions.noAuthorization'),
            transaction.customer ? (
              <Link
                key="customer"
                to={`/customers/${transaction.customer.id}`}
                className="underline"
              >
                {transaction.customer.name}
              </Link>
            ) : (
              '–'
            ),
            transaction.meterStartWh === null ? '–' : format.reading(transaction.meterStartWh),
            transaction.meterStopWh === null ? '–' : format.reading(transaction.meterStopWh),
            transaction.quantity === null ? '–' : format.kwh(transaction.quantity),
            <div key="condition">
              {transaction.condition === 'notPriceable' ||
              transaction.condition === 'ofArchivedCustomer' ? (
                <Badge tone="warning">
                  {t(`transactions.conditions.${transaction.condition}`)}
                </Badge>
              ) : (
                t(`transactions.conditions.${transaction.condition}`)
              )}
              {transaction.hold && (
                <span className="block max-w-xs text-xs">
                  {transaction.hold.release &&
                    `${t('transactions.releasedBy', {
                      user: transaction.hold.release.releasedBy,
                      time: format.time(transaction.hold.release.releasedAt),
                    })} `}
                  {t(`transactions.holdReasons.${transaction.hold.reason}`)}
                  {transaction.hold.reason === 'totalContradicts' &&
                    transaction.citrineosTotalKwh !== null &&
                    ` ${t('transactions.citrineosTotal', {
                      total: format.kwh(String(transaction.citrineosTotalKwh)),
                    })}`}
                </span>
              )}
              {transaction.condition === 'dismissed' && transaction.dismissal && (
                <span className="block text-xs">
                  {t('transactions.dismissedBy', {
                    reason: transaction.dismissal.reason,
                    user: transaction.dismissal.dismissedBy,
                    time: format.time(transaction.dismissal.dismissedAt),
                  })}
                </span>
              )}
              {/* What takes the Transaction out of its condition stands beside it. */}
              {/* On a Draft a held Transaction is a blocked line, which a release unblocks. */}
              {(transaction.condition === 'held' || transaction.condition === 'onDraft') &&
                transaction.hold?.releasable &&
                transaction.meterStartWh !== null &&
                transaction.meterStopWh !== null && (
                  <div className="mt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setReleasing({
                          id: transaction.id,
                          quantityWh:
                            (transaction.meterStopWh ?? 0) - (transaction.meterStartWh ?? 0),
                        })
                      }
                    >
                      {t('transactions.release')}
                    </Button>
                  </div>
                )}
              {transaction.condition === 'ofArchivedCustomer' && transaction.customer && (
                <div className="mt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={restoreCustomer.isPending}
                    onClick={() => restoreCustomer.mutate({ id: transaction.customer?.id ?? '' })}
                  >
                    {t('transactions.restoreCustomer')}
                  </Button>
                </div>
              )}
            </div>,
          ],
          menu: menuOf(transaction),
        }))}
        footer={hints.map((hint) => (
          <p key={hint} className="text-xs text-muted-foreground">
            {t(`transactions.${hint}`)}
          </p>
        ))}
      />
      {releasing && (
        <ReleaseDialog
          transactionId={releasing.id}
          quantityWh={releasing.quantityWh}
          onClose={() => setReleasing(undefined)}
        />
      )}
      {dismissing && (
        <DismissDialog transactionId={dismissing} onClose={() => setDismissing(undefined)} />
      )}
    </>
  )
}

/**
 * Releases a Held Transaction. It shows the quantity the release accepts, the
 * reading difference, and offers nothing to change it.
 */
function ReleaseDialog({
  transactionId,
  quantityWh,
  onClose,
}: {
  transactionId: string
  quantityWh: number
  onClose: () => void
}) {
  const { t } = useTranslation()
  const format = useFormat()
  const release = useMutation(api.transactions.release.mutationOptions({ onSuccess: onClose }))

  return (
    <ConfirmDialog
      title={t('transactions.releaseTitle')}
      submitLabel={t('transactions.release')}
      pending={release.isPending}
      error={release.error}
      onClose={onClose}
      onConfirm={() => release.mutate({ id: transactionId })}
    >
      <DialogText>
        {t('transactions.releaseIntro', { quantity: format.reading(quantityWh) })}
      </DialogText>
      <DialogText>{t('transactions.releaseStale')}</DialogText>
    </ConfirmDialog>
  )
}

/** Dismisses a Transaction: the reason is mandatory. */
function DismissDialog({ transactionId, onClose }: { transactionId: string; onClose: () => void }) {
  const { t } = useTranslation()
  const [reason, setReason] = useState('')
  const dismiss = useMutation(api.transactions.dismiss.mutationOptions({ onSuccess: onClose }))

  return (
    <FormDialog
      title={t('transactions.dismissTitle')}
      submitLabel={t('transactions.dismiss')}
      pending={dismiss.isPending}
      error={dismiss.error}
      onClose={onClose}
      onSubmit={() => dismiss.mutate({ id: transactionId, reason })}
    >
      <DialogText>{t('transactions.dismissIntro')}</DialogText>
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
