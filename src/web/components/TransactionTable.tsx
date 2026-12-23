import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import type { inferOutput } from '@trpc/tanstack-react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { AuthorizationPicker, type PickedAuthorization } from '@/components/AuthorizationPicker'
import { Badge } from '@/components/Badge'
import { Notice } from '@/components/Card'
import { CustomerPicker, type PickedCustomer } from '@/components/CustomerPicker'
import { DataTable } from '@/components/DataTable'
import { ConfirmDialog, DialogText, FormDialog } from '@/components/Dialog'
import { Facts } from '@/components/Facts'
import { Field } from '@/components/Field'
import { FilterButtons } from '@/components/FilterButtons'
import { PickedFilter } from '@/components/PickedFilter'
import { DayFilter } from '@/components/SearchField'
import { StationOfLine } from '@/components/StationOfLine'
import { Input, Select } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFormat, useToday } from '@/lib/format'
import { useListAddress } from '@/lib/list-address'
import { useFailureText } from '@/lib/refusal'
import { type TransactionCondition, transactionConditions } from '../../shared/conditions.ts'
import { lastTwelveMonths } from '../../shared/days.ts'
import { exportPresets } from '../../shared/export-spans.ts'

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

type Listed = inferOutput<typeof api.transactions.list>['rows'][number]

/** An id in the address; what is none, in an address typed by hand, counts as not given. */
const idOf = (text: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text)
    ? text
    : ''

/**
 * The period the address names: the last twelve months unless it says all
 * periods, or a first or a last day.
 */
function usePeriod(list: ReturnType<typeof useListAddress>) {
  const today = useToday()
  const spans = exportPresets(today)
  const presets = {
    lastTwelveMonths: lastTwelveMonths(today),
    previousMonth: spans.previousMonth,
    previousYear: spans.previousYear,
    all: { from: '', to: '' },
  }
  const given = { from: list.day('from'), to: list.day('to') }
  const period =
    list.get('period') === 'all'
      ? presets.all
      : given.from || given.to
        ? given
        : presets.lastTwelveMonths
  const names = Object.keys(presets) as (keyof typeof presets)[]
  const isPreset = (name: keyof typeof presets) =>
    presets[name].from === period.from && presets[name].to === period.to
  return {
    ...period,
    names,
    name: names.find(isPreset),
    choose: ({ from, to }: { from: string; to: string }, options?: { replace?: boolean }) => {
      const standard = presets.lastTwelveMonths
      const changes =
        from === '' && to === ''
          ? { period: 'all', from: '', to: '' }
          : from === standard.from && to === standard.to
            ? { period: '', from: '', to: '' }
            : { period: '', from, to }
      list.set(changes, options)
    },
    presets,
  }
}

/**
 * The copied Transactions page by page, narrowed by what the address names,
 * all of them or those of one Customer. It always has a period, and says how
 * many Unassigned and Held Transactions lie outside it. The acts "release",
 * "dismiss" and "restore" are in the menu of a row; readings and
 * explanations are in its details. A Transaction of an Archived Customer has
 * two options: restore the Customer, or dismiss the Transaction. Nothing here
 * enters or edits a quantity.
 */
export function TransactionTable({ title, customerId }: { title: string; customerId?: string }) {
  const { t } = useTranslation()
  const format = useFormat()
  const failureText = useFailureText()
  const list = useListAddress()
  const period = usePeriod(list)
  const condition = transactionConditions.find((each) => each === list.get('condition'))
  const wanted = {
    customer: idOf(list.get('customer')),
    authorization: idOf(list.get('authorization')),
    station: idOf(list.get('station')),
  }
  const days = { from: period.from || undefined, to: period.to || undefined }
  const transactions = useQuery(
    api.transactions.list.queryOptions(
      {
        page: list.page,
        size: list.size,
        ...days,
        condition,
        customerId: customerId ?? (wanted.customer || undefined),
        authorizationId: wanted.authorization || undefined,
        stationId: wanted.station || undefined,
      },
      { placeholderData: keepPreviousData },
    ),
  )
  const outside = useQuery(
    api.transactions.outsidePeriod.queryOptions(
      { ...days, customerId },
      { enabled: period.name !== 'all' },
    ),
  )
  const stations = useQuery(api.stations.list.queryOptions())
  const restore = useMutation(api.transactions.restore.mutationOptions())
  const restoreCustomer = useMutation(api.customers.restore.mutationOptions())
  const [dismissing, setDismissing] = useState<string>()
  const [releasing, setReleasing] = useState<{ id: string; quantityWh: number }>()

  const rows = transactions.data?.rows ?? []
  const shows = (each: TransactionCondition) =>
    rows.some((transaction) => transaction.condition === each)
  const hints = [
    shows('notPriceable') && ('notPriceableHint' as const),
    shows('ofArchivedCustomer') && ('ofArchivedCustomerHint' as const),
    shows('held') && ('heldHint' as const),
  ].filter((hint) => hint !== false)

  const menuOf = (transaction: Listed) => {
    const { id, meterStartWh, meterStopWh } = transaction
    const items = [
      // On a Draft a held Transaction is a blocked line, which a release unblocks.
      (transaction.condition === 'held' || transaction.condition === 'onDraft') &&
        transaction.hold?.releasable &&
        meterStartWh !== null &&
        meterStopWh !== null && {
          label: t('transactions.release'),
          onSelect: () => setReleasing({ id, quantityWh: meterStopWh - meterStartWh }),
        },
      transaction.condition === 'ofArchivedCustomer' &&
        transaction.customer && {
          label: t('transactions.restoreCustomer'),
          disabled: restoreCustomer.isPending,
          onSelect: () => restoreCustomer.mutate({ id: transaction.customer?.id ?? '' }),
        },
      dismissable.includes(transaction.condition) && {
        label: t('transactions.dismiss'),
        onSelect: () => setDismissing(id),
      },
      transaction.condition === 'dismissed' && {
        label: t('transactions.restore'),
        disabled: restore.isPending,
        onSelect: () => restore.mutate({ id }),
      },
    ].filter((item) => item !== false && item !== null && item !== undefined)
    return items.length > 0 ? { of: format.time(transaction.startedAt), items } : undefined
  }

  /** What a filter is set to; its name comes with the rows, unless it has been deleted. */
  const nameOf = (name: string | undefined) =>
    name ?? (transactions.data && !transactions.isPlaceholderData ? '–' : '…')

  const failed = restore.error ?? restoreCustomer.error
  const missed = period.name === 'all' ? undefined : outside.data
  const narrowed = Boolean(
    condition ||
      (!customerId && wanted.customer) ||
      wanted.authorization ||
      wanted.station ||
      period.name !== 'lastTwelveMonths',
  )

  return (
    <>
      {failed && (
        <div className="mb-5">
          <Notice tone="error">{failureText(failed)}</Notice>
        </div>
      )}
      <DataTable
        title={title}
        intro={t('transactions.intro')}
        query={transactions}
        pages={list.pagesOf(transactions)}
        filters={
          <>
            <FilterButtons
              label={t('transactions.period')}
              options={period.names.map((name) => ({
                value: name,
                label: t(`transactions.periods.${name}`),
              }))}
              value={period.name}
              onChange={(name) => period.choose(period.presets[name])}
            />
            <DayFilter
              label={t('transactions.startedFrom')}
              value={period.from}
              max={period.to}
              onChange={(from) => period.choose({ from, to: period.to }, { replace: true })}
            />
            <DayFilter
              label={t('transactions.startedTo')}
              value={period.to}
              min={period.from}
              onChange={(to) => period.choose({ from: period.from, to }, { replace: true })}
            />
            {/* The period stands on a line of its own. */}
            <div className="hidden basis-full md:block" />
            <Field label={t('transactions.condition')} className="w-full sm:w-64">
              {(id) => (
                <Select
                  id={id}
                  value={condition ?? ''}
                  onChange={(event) => list.set({ condition: event.target.value })}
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
            {!customerId && (
              <PickedFilter<PickedCustomer>
                label={t('transactions.customer')}
                all={t('transactions.allCustomers')}
                chosen={wanted.customer && nameOf(transactions.data?.customer?.name)}
                onChange={(id) => list.set({ customer: id })}
                picker={(value, onChange) => (
                  <CustomerPicker className="sm:col-span-2" value={value} onChange={onChange} />
                )}
              />
            )}
            <PickedFilter<PickedAuthorization>
              label={t('transactions.authorization')}
              all={t('transactions.allAuthorizations')}
              chosen={wanted.authorization && nameOf(transactions.data?.authorization?.label)}
              onChange={(id) => list.set({ authorization: id })}
              picker={(value, onChange) => (
                <AuthorizationPicker ofAny value={value} onChange={onChange} />
              )}
            />
            <Field label={t('transactions.station')} className="w-full sm:w-48">
              {(id) => (
                <Select
                  id={id}
                  value={wanted.station}
                  onChange={(event) => list.set({ station: event.target.value })}
                >
                  <option value="">{t('transactions.allStations')}</option>
                  {stations.data?.map((station) => (
                    <option key={station.id} value={station.id}>
                      {station.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </>
        }
        empty={t('transactions.emptyPeriod')}
        narrowed={narrowed && { empty: t('transactions.emptyFilter'), onReset: list.reset }}
        columns={[
          { label: t('transactions.start') },
          { label: t('transactions.station') },
          { label: t('transactions.authorization') },
          ...(customerId ? [] : [{ label: t('transactions.customer') }]),
          { label: t('transactions.quantity'), align: 'right' },
          { label: t('transactions.condition') },
        ]}
        rows={rows.map((transaction) => ({
          key: transaction.id,
          muted: transaction.condition === 'dismissed',
          cells: [
            format.time(transaction.startedAt),
            <StationOfLine key="station" line={transaction} />,
            transaction.authorizationId ? (
              <Link
                key="authorization"
                to={`/authorizations/${transaction.authorizationId}`}
                className="underline"
              >
                {transaction.label}
              </Link>
            ) : (
              (transaction.rawToken ?? t('transactions.noAuthorization'))
            ),
            ...(customerId
              ? []
              : [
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
                ]),
            transaction.quantity === null ? '–' : format.kwh(transaction.quantity),
            transaction.condition === 'notPriceable' ||
            transaction.condition === 'ofArchivedCustomer' ? (
              <Badge key="condition" tone="warning">
                {t(`transactions.conditions.${transaction.condition}`)}
              </Badge>
            ) : (
              t(`transactions.conditions.${transaction.condition}`)
            ),
          ],
          details: {
            of: format.time(transaction.startedAt),
            content: <Details {...transaction} />,
          },
          menu: menuOf(transaction),
        }))}
        footer={hints.map((hint) => (
          <p key={hint} className="text-xs text-muted-foreground">
            {t(`transactions.${hint}`)}
          </p>
        ))}
      >
        {period.name !== 'all' && outside.isError && (
          <Notice tone="warning">{t('transactions.outside.failed')}</Notice>
        )}
        {missed && missed.unassigned + missed.held > 0 && (
          <Notice tone="warning">
            {t('transactions.outside.intro')}{' '}
            {(['unassigned', 'held'] as const)
              .filter((each) => missed[each] > 0)
              .map((each, index) => (
                <span key={each}>
                  {index > 0 && ', '}
                  <Link
                    to={{ search: `?period=all&condition=${each}` }}
                    className="font-medium underline"
                  >
                    {t(`transactions.outside.${each}`, { count: missed[each] })}
                  </Link>
                </span>
              ))}
          </Notice>
        )}
      </DataTable>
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

/** What the row has no room for: its end, its readings, and why it is held, released or dismissed. */
function Details({
  endedAt,
  meterStartWh,
  meterStopWh,
  citrineosTotalKwh,
  hold,
  dismissal,
}: Listed) {
  const { t } = useTranslation()
  const format = useFormat()
  const reading = (wh: number | null) => (wh === null ? '–' : format.reading(wh))
  return (
    <Facts
      facts={[
        { label: t('transactions.end'), value: endedAt ? format.time(endedAt) : '–' },
        { label: t('transactions.meterStart'), value: reading(meterStartWh) },
        { label: t('transactions.meterStop'), value: reading(meterStopWh) },
        hold && {
          label: t('transactions.holdReason'),
          value: (
            <>
              {t(`transactions.holdReasons.${hold.reason}`)}
              {hold.reason === 'totalContradicts' &&
                citrineosTotalKwh !== null &&
                ` ${t('transactions.citrineosTotal', {
                  total: format.kwh(String(citrineosTotalKwh)),
                })}`}
            </>
          ),
        },
        hold?.release && {
          label: t('transactions.released'),
          value: t('transactions.by', {
            user: hold.release.releasedBy,
            time: format.time(hold.release.releasedAt),
          }),
        },
        dismissal &&
          !dismissal.restoredAt && {
            label: t('transactions.dismissed'),
            value: t('transactions.dismissedBy', {
              reason: dismissal.reason,
              user: dismissal.dismissedBy,
              time: format.time(dismissal.dismissedAt),
            }),
          },
      ]}
    />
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
