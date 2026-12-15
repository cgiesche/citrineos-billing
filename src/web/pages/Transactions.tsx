import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { Card, Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { Dialog } from '@/components/Dialog'
import { Field } from '@/components/Field'
import { PageTitle } from '@/components/PageTitle'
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

  return (
    <>
      <PageTitle>{t('nav.transactions')}</PageTitle>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Button onClick={() => sync.mutate()} disabled={sync.isPending}>
          <RefreshCw className={sync.isPending ? 'animate-spin' : undefined} />
          {sync.isPending ? t('sync.running') : t('sync.run')}
        </Button>
        <p className="text-sm text-muted-foreground">{t('transactions.intro')}</p>
      </div>
      <div className="mb-5 space-y-2">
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
      <Card>
        <div className="mb-4 max-w-xs">
          <Field label={t('transactions.condition')}>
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
        </div>
        <DataTable
          empty={
            transactions.isPending
              ? t('app.loading')
              : condition
                ? t('transactions.emptyFilter')
                : t('transactions.empty')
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
            { label: '' },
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
              <span key="condition">
                {transaction.condition === 'notPriceable' ||
                transaction.condition === 'ofArchivedCustomer' ? (
                  <span className="rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                    {t(`transactions.conditions.${transaction.condition}`)}
                  </span>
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
              </span>,
              transaction.condition === 'dismissed' ? (
                <Button
                  key="restore"
                  variant="outline"
                  size="sm"
                  disabled={restore.isPending}
                  onClick={() => restore.mutate({ id: transaction.id })}
                >
                  {t('transactions.restore')}
                </Button>
              ) : dismissable.includes(transaction.condition) ? (
                <span key="actions" className="inline-flex gap-2">
                  {/* On a Draft a held Transaction is a blocked line, which a release unblocks. */}
                  {(transaction.condition === 'held' || transaction.condition === 'onDraft') &&
                    transaction.hold?.releasable &&
                    transaction.meterStartWh !== null &&
                    transaction.meterStopWh !== null && (
                      <Button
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
                    )}
                  {transaction.condition === 'ofArchivedCustomer' && transaction.customer && (
                    <Button
                      size="sm"
                      disabled={restoreCustomer.isPending}
                      onClick={() => restoreCustomer.mutate({ id: transaction.customer?.id ?? '' })}
                    >
                      {t('transactions.restoreCustomer')}
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={() => setDismissing(transaction.id)}>
                    {t('transactions.dismiss')}
                  </Button>
                </span>
              ) : (
                ''
              ),
            ],
          }))}
        />
        {transactions.data?.some((transaction) => transaction.condition === 'notPriceable') && (
          <p className="mt-4 text-xs text-muted-foreground">{t('transactions.notPriceableHint')}</p>
        )}
        {transactions.data?.some(
          (transaction) => transaction.condition === 'ofArchivedCustomer',
        ) && (
          <p className="mt-4 text-xs text-muted-foreground">
            {t('transactions.ofArchivedCustomerHint')}
          </p>
        )}
        {transactions.data?.some((transaction) => transaction.condition === 'held') && (
          <p className="mt-4 text-xs text-muted-foreground">{t('transactions.heldHint')}</p>
        )}
      </Card>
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
  const failureText = useFailureText()
  const release = useMutation(api.transactions.release.mutationOptions({ onSuccess: onClose }))

  return (
    <Dialog title={t('transactions.releaseTitle')} onClose={onClose}>
      <p className="mb-2 text-sm text-muted-foreground">
        {t('transactions.releaseIntro', { quantity: format.reading(quantityWh) })}
      </p>
      <p className="mb-4 text-sm text-muted-foreground">{t('transactions.releaseStale')}</p>
      <div className="flex gap-2">
        <Button disabled={release.isPending} onClick={() => release.mutate({ id: transactionId })}>
          {t('transactions.release')}
        </Button>
        <Button variant="outline" disabled={release.isPending} onClick={onClose}>
          {t('common.cancel')}
        </Button>
      </div>
      {release.isError && (
        <div className="mt-4">
          <Notice tone="error">{failureText(release.error)}</Notice>
        </div>
      )}
    </Dialog>
  )
}

/** Dismisses a Transaction: the reason is mandatory. */
function DismissDialog({ transactionId, onClose }: { transactionId: string; onClose: () => void }) {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const [reason, setReason] = useState('')
  const dismiss = useMutation(api.transactions.dismiss.mutationOptions({ onSuccess: onClose }))

  return (
    <Dialog title={t('transactions.dismissTitle')} onClose={onClose}>
      <p className="mb-4 text-sm text-muted-foreground">{t('transactions.dismissIntro')}</p>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          dismiss.mutate({ id: transactionId, reason })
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
        <div className="flex gap-2">
          <Button type="submit" disabled={dismiss.isPending}>
            {t('transactions.dismiss')}
          </Button>
          <Button type="button" variant="outline" disabled={dismiss.isPending} onClick={onClose}>
            {t('common.cancel')}
          </Button>
        </div>
        {dismiss.isError && <Notice tone="error">{failureText(dismiss.error)}</Notice>}
      </form>
    </Dialog>
  )
}
