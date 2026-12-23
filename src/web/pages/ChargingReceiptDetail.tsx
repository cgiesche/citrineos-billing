import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { Card, Notice } from '@/components/Card'
import { useCostBasisMethods } from '@/components/CostBasis'
import { DataTable } from '@/components/DataTable'
import { Deliveries, SendAct } from '@/components/Deliveries'
import { ConfirmDialog, DialogText, FormDialog } from '@/components/Dialog'
import { Discrepancies } from '@/components/Discrepancies'
import { Facts } from '@/components/Facts'
import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { RowMenu } from '@/components/RowMenu'
import { SettingsLink } from '@/components/SettingsLink'
import { StationOfLine } from '@/components/StationOfLine'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useDeletion } from '@/components/useDeletion'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { rememberIssued } from '@/lib/just-issued'
import { useFailureText } from '@/lib/refusal'
import { receiptAddressing } from '../../shared/receipt-addressing.ts'
import { isGone, PageNotLoaded } from './PageNotLoaded.tsx'

/** What the pane beside the list of Drafts leads to. */
export type Pane = {
  /** The list alone, once the Draft is gone. */
  list: string
  /** Once it is issued: the next Draft, or the list after the last one. */
  next: string
  onIssued: (number: string) => void
}

/**
 * A Charging Receipt. As a Draft: the review with what is missing, Issue and
 * delete, the watermarked preview, and its lines as of now, each of which can
 * be removed. Issued: as frozen, with the stored PDF, sending, and the
 * Withdrawal, its only correction. Withdrawn: the same, marked as withdrawn. There is no
 * payment status, no VAT and nothing to edit (spec sections 5.1 and 5.6).
 */
export function ChargingReceiptDetail({
  pane,
}: {
  /** As the pane beside the list of Drafts of the Invoicing run, which is where it leads back to. */
  pane?: Pane & { id: string }
} = {}) {
  const params = useParams()
  const id = pane?.id ?? params.id ?? ''
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage === 'de' ? 'de' : 'en'
  const format = useFormat()
  const navigate = useNavigate()
  const failureText = useFailureText()
  const { nameOf } = useCostBasisMethods()
  const receipt = useQuery(api.chargingReceipts.get.queryOptions({ id }, { retry: false }))
  const [confirming, setConfirming] = useState(false)
  const customerPage = `/customers/${receipt.data?.customerId ?? ''}`
  // Where the Draft is left for once it is gone.
  const after = pane?.list ?? `${customerPage}/documents`
  const issue = useMutation(
    api.chargingReceipts.issue.mutationOptions({
      // "Send all" of the Invoicing run covers it.
      onSuccess: () => pane && rememberIssued([{ kind: 'chargingReceipt', id }]),
    }),
  )
  const remove = useMutation(
    api.chargingReceipts.deleteDraft.mutationOptions({ onSuccess: () => navigate(after) }),
  )
  const removeLine = useMutation(
    api.chargingReceipts.removeLine.mutationOptions({
      // The Draft went with its last line.
      onSuccess: ({ draftDeleted }) => draftDeleted && navigate(after),
    }),
  )
  const refresh = useMutation(api.chargingReceipts.refresh.mutationOptions())
  const deletion = useDeletion()

  // Once deleted, the Draft is gone before the browser has left this page.
  if (remove.isSuccess || removeLine.data?.draftDeleted || (pane && issue.isSuccess)) return null
  if (pane && isGone(receipt)) return <Notice tone="warning">{t('refusals.notFound')}</Notice>
  if (!receipt.data || isGone(receipt)) return <PageNotLoaded query={receipt} />
  const { data } = receipt
  const isDraft = data.state === 'draft'
  const addressing = receiptAddressing({ ...data, issuer: data.operator })
  const blocked = data.issueBlockedBy.length > 0
  /** The Draft goes with its last line, so that one is asked about. */
  const removeLineOf = (transactionId: string) => {
    if (data.lines.length > 1) return removeLine.mutate({ id, transactionId })
    deletion.ask({
      label: t('invoices.deleteDraft'),
      text: t('invoices.deleteDraftWithLastLine', { name: data.customer.name }),
      act: () => removeLine.mutateAsync({ id, transactionId }),
    })
  }
  // With quantity only there is no price column, no amount and no money total.
  const withPrices = data.costBasis.method !== 'quantityOnly'
  const previewUrl = `/files/charging-receipts/${data.id}/preview.pdf`
  // What the preview shows of the Draft that can change on this page.
  const previewOf = `${data.lines.map((line) => `${line.quantity} ${line.amountCents}`).join(' ')}`
  const month = new Intl.DateTimeFormat(language, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const totalQuantityWh = data.lines.reduce(
    (sum, line) => sum + (line.quantity === null ? 0 : Math.round(Number(line.quantity) * 1000)),
    0,
  )

  const title = isDraft
    ? t('chargingReceipts.draftOf', { name: data.customer.name })
    : `${t('chargingReceipts.chargingReceipt')} ${data.number}`
  const identity = (
    <>
      <Link to={customerPage} className="underline">
        {data.customer.name}
      </Link>{' '}
      · {t('customers.customerNumber')} {data.customer.customerNumber} ·{' '}
      {t('chargingReceipts.receiptPeriod')} {format.day(data.period.from)} –{' '}
      {format.day(data.period.to)} · {t('customers.documentLanguage')}{' '}
      {t(`language.${data.language}`)}
    </>
  )

  return (
    <>
      <PageHeader
        title={title}
        level={pane ? 2 : 1}
        back={pane ? undefined : { to: '/documents', label: t('nav.documents') }}
        details={identity}
      >
        {isDraft ? (
          <>
            <Button disabled={blocked} onClick={() => setConfirming(true)}>
              {t('invoices.issue')}
            </Button>
            <RowMenu
              inHeader
              of={title}
              items={[
                {
                  label: t('invoices.deleteDraft'),
                  destructive: true,
                  onSelect: () =>
                    deletion.ask({
                      label: t('invoices.deleteDraft'),
                      text: t('invoices.deleteDraftConfirm', { name: data.customer.name }),
                      act: () => remove.mutateAsync({ id }),
                    }),
                },
              ]}
            />
          </>
        ) : (
          <>
            <Button asChild variant="outline">
              <a
                href={`/files/charging-receipts/${data.id}/charging-receipt.pdf`}
                target="_blank"
                rel="noreferrer"
              >
                {t('invoices.openPdf')}
              </a>
            </Button>
            <SendAct document={{ kind: 'chargingReceipt', id }} number={data.number ?? ''} />
            {data.state === 'issued' && <Withdraw id={id} number={data.number ?? ''} />}
          </>
        )}
      </PageHeader>

      {(removeLine.isError || refresh.isError) && (
        <div className="mb-5">
          <Notice tone="error">{failureText(removeLine.error ?? refresh.error)}</Notice>
        </div>
      )}

      {data.withdrawal && (
        <div className="mb-5">
          <Notice tone="warning">
            <p className="font-medium">{t('chargingReceipts.withdrawnNotice')}</p>
            <p className="mt-1">
              {t('chargingReceipts.withdrawnByUser')}: {data.withdrawal.by ?? '–'},{' '}
              {format.time(data.withdrawal.at)}
            </p>
            <p className="mt-1">
              {t('chargingReceipts.withdrawalReason')}: {data.withdrawal.reason}
            </p>
            {data.replacedBy && (
              <p className="mt-1">
                {t('chargingReceipts.replacedBy')}{' '}
                <Link to={`/charging-receipts/${data.replacedBy.id}`} className="underline">
                  {data.replacedBy.number}
                </Link>{' '}
                ({format.day(data.replacedBy.issuedOn)})
              </p>
            )}
          </Notice>
        </div>
      )}

      {isDraft && data.replaces && (
        <div className="mb-5">
          <Notice tone="warning">
            {t('chargingReceipts.willReplace', {
              number: data.replaces.number,
              date: format.day(data.replaces.issuedOn),
            })}
          </Notice>
        </div>
      )}

      {isDraft && blocked && (
        <div className="mb-5">
          <Notice tone="warning">
            <p className="font-medium">{t('invoices.issueBlocked')}</p>
            <ul className="mt-1 list-disc pl-5">
              {data.issueBlockedBy.map((blocker) => (
                <li key={blocker}>
                  {t(`chargingReceipts.blockers.${blocker}`)}{' '}
                  {(blocker === 'customerName' || blocker === 'vehicleReference') && (
                    <Link
                      to={`${customerPage}/${blocker === 'customerName' ? 'master-data' : `assignments/${data.assignmentId}`}`}
                      className="underline"
                    >
                      {data.customer.name || t('nav.customers')}
                    </Link>
                  )}
                  {(blocker.startsWith('operator') || blocker === 'referenceValueMissing') && (
                    <SettingsLink blocker={blocker} />
                  )}
                  {blocker === 'referenceValueMissing' && (
                    <ul className="mt-1 list-disc pl-5">
                      {data.missingReferenceValues.map((missing) => (
                        <li key={`${missing.series} ${missing.year}`}>
                          {t('chargingReceipts.missingReferenceValue', {
                            name: missing.name[language],
                            year: missing.year,
                          })}
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </Notice>
        </div>
      )}

      {isDraft && data.refreshable > 0 && (
        <div className="mb-5">
          <Notice tone="warning">
            <p>{t('chargingReceipts.refreshHint', { count: data.refreshable })}</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-2"
              disabled={refresh.isPending}
              onClick={() => refresh.mutate({ id })}
            >
              {t('invoices.refresh')}
            </Button>
          </Notice>
        </div>
      )}

      <Card intro={t('chargingReceipts.intro')}>
        <Facts
          facts={[
            !isDraft && {
              label: t('chargingReceipts.date'),
              value: data.issuedOn ? format.day(data.issuedOn) : '–',
            },
            !isDraft && {
              label: t('invoices.issuedByUser'),
              value: `${data.issuedBy ?? '–'}${data.issuedAt ? `, ${format.time(data.issuedAt)}` : ''}`,
            },
            !isDraft &&
              data.replaces && {
                label: t('chargingReceipts.replaces'),
                value: (
                  <>
                    {/* A purged Charging Receipt is named, with nothing to open. */}
                    {data.replaces.id ? (
                      <Link to={`/charging-receipts/${data.replaces.id}`} className="underline">
                        {data.replaces.number}
                      </Link>
                    ) : (
                      data.replaces.number
                    )}{' '}
                    ({format.day(data.replaces.issuedOn)})
                  </>
                ),
              },
            { label: t('chargingReceipts.vehicle'), value: data.vehicleReference || '–' },
            { label: t('chargingReceipts.sender'), value: addressing.sender.name || '–' },
            {
              label: t('chargingReceipts.recipient'),
              value: (
                <span className="whitespace-pre-line">
                  {addressing.to === 'employer'
                    ? [addressing.recipient.name, addressing.recipient.address]
                        .filter(Boolean)
                        .join('\n')
                    : addressing.recipient.name || '–'}
                </span>
              ),
            },
            {
              label: t('chargingReceipts.costBasis'),
              value: (
                <>
                  {nameOf(data.costBasis.method)}
                  {data.costBasis.statutory &&
                    ` (${t('chargingReceipts.statutoryValue', {
                      year: data.costBasis.statutory.year,
                      price: format.price(String(data.costBasis.statutory.valueE4 / 10_000)),
                    })})`}
                  {data.costBasis.householdPrices.map((price) => (
                    <span key={price.validFrom} className="block">
                      {t('chargingReceipts.householdPriceFrom', {
                        day: format.day(price.validFrom),
                        price: format.price(String(price.priceE4 / 10_000)),
                      })}
                    </span>
                  ))}
                </>
              ),
            },
          ]}
        />
      </Card>

      {isDraft && (
        <Card title={t('invoices.preview')} intro={t('chargingReceipts.previewHint')}>
          {/* Rendered anew when the Draft has changed; a phone opens it by the link. */}
          <iframe
            key={previewOf}
            src={previewUrl}
            title={t('chargingReceipts.previewOf', { name: data.customer.name })}
            className="mb-3 hidden h-[70vh] w-full rounded-md border md:block"
          />
          <Button asChild variant="outline">
            <a href={previewUrl} target="_blank" rel="noreferrer">
              {t('invoices.openPreview')}
            </a>
          </Button>
        </Card>
      )}

      {!isDraft && (
        <Deliveries
          document={{ kind: 'chargingReceipt', id: data.id }}
          pdfPath={`/files/charging-receipts/${data.id}/charging-receipt.pdf`}
        />
      )}
      <Discrepancies discrepancies={data.discrepancies} />

      <DataTable
        title={t('invoices.lines')}
        footer={
          <dl className="ml-auto grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm tabular-nums">
            {data.subtotals.map((subtotal) => (
              <div key={subtotal.month} className="contents">
                <dt>
                  {t('chargingReceipts.subtotal', {
                    month: month.format(new Date(`${subtotal.month}-01T00:00:00Z`)),
                  })}
                </dt>
                <dd className="text-right">
                  {format.reading(subtotal.quantityWh)} kWh
                  {subtotal.amountCents !== null && ` · ${format.money(subtotal.amountCents)}`}
                </dd>
              </div>
            ))}
            <dt className="font-semibold">{t('chargingReceipts.totalQuantity')}</dt>
            <dd className="text-right font-semibold">{format.reading(totalQuantityWh)} kWh</dd>
            {data.totalCents !== null && (
              <>
                <dt className="font-semibold">{t('chargingReceipts.total')}</dt>
                <dd className="text-right font-semibold">{format.money(data.totalCents)}</dd>
              </>
            )}
          </dl>
        }
        empty={t('common.none')}
        columns={[
          { label: t('transactions.position'), align: 'right' },
          { label: t('transactions.start') },
          { label: t('transactions.end') },
          { label: t('transactions.station') },
          { label: t('transactions.authorization') },
          { label: t('transactions.meterStart'), align: 'right' },
          { label: t('transactions.meterStop'), align: 'right' },
          { label: t('transactions.quantity'), align: 'right' },
          ...(withPrices
            ? [
                { label: t('chargingReceipts.unitPrice'), align: 'right' as const },
                { label: t('chargingReceipts.amount'), align: 'right' as const },
              ]
            : []),
        ]}
        rows={data.lines.map((line, index) => ({
          key: line.transactionId,
          muted: line.blockedBy !== null,
          cells: [
            index + 1,
            format.time(line.startedAt),
            line.endedAt ? format.time(line.endedAt) : '–',
            <StationOfLine key="station" line={line} />,
            line.label,
            line.meterStartWh === null ? '–' : format.reading(line.meterStartWh),
            line.meterStopWh === null ? '–' : format.reading(line.meterStopWh),
            line.blockedBy ? (
              <span key="blocked" className="block max-w-xs text-xs font-medium text-amber-900">
                {line.blockedBy.reason === 'held'
                  ? t('invoices.blockedHeld', {
                      reason: t(`transactions.holdReasons.${line.blockedBy.hold}`),
                    })
                  : t('chargingReceipts.blockedNoValue')}
              </span>
            ) : line.quantity === null ? (
              '–'
            ) : (
              format.kwh(line.quantity)
            ),
            ...(withPrices
              ? [
                  line.unitPrice === null ? '–' : format.price(line.unitPrice),
                  line.amountCents === null ? '–' : format.money(line.amountCents),
                ]
              : []),
          ],
          menu: isDraft
            ? {
                of: format.time(line.startedAt),
                items: [
                  {
                    label: t('invoices.removeLine'),
                    destructive: true,
                    disabled: removeLine.isPending,
                    onSelect: () => removeLineOf(line.transactionId),
                  },
                ],
              }
            : undefined,
        }))}
      />
      {confirming && (
        <ConfirmDialog
          title={t('chargingReceipts.issueTitle', { name: data.customer.name })}
          submitLabel={t('invoices.issueNow')}
          pending={issue.isPending}
          error={issue.error}
          onClose={() => setConfirming(false)}
          onConfirm={() =>
            issue.mutate(
              { id },
              {
                onSuccess: ({ number }) => {
                  setConfirming(false)
                  if (!pane) return
                  pane.onIssued(number)
                  navigate(pane.next)
                },
              },
            )
          }
        >
          <div className="sm:col-span-2">
            <Notice tone="warning">{t('chargingReceipts.issueConfirm')}</Notice>
          </div>
        </ConfirmDialog>
      )}
      {deletion.dialog}
    </>
  )
}

/** Withdrawing: a mandatory reason and a warning. No document comes of it. */
function Withdraw({ id, number }: { id: string; number: string }) {
  const { t } = useTranslation()
  const [asking, setAsking] = useState(false)
  const [reason, setReason] = useState('')
  const withdraw = useMutation(api.chargingReceipts.withdraw.mutationOptions())

  return (
    <>
      <RowMenu
        inHeader
        of={number}
        items={[
          {
            label: t('chargingReceipts.withdraw.action'),
            destructive: true,
            onSelect: () => setAsking(true),
          },
        ]}
      />
      {asking && (
        <FormDialog
          title={t('chargingReceipts.withdraw.title')}
          submitLabel={t('chargingReceipts.withdraw.now')}
          destructive
          pending={withdraw.isPending}
          disabled={reason.trim() === ''}
          error={withdraw.error}
          onClose={() => setAsking(false)}
          onSubmit={() => withdraw.mutate({ id, reason })}
        >
          <DialogText>{t('chargingReceipts.withdraw.intro')}</DialogText>
          <div className="space-y-3 sm:col-span-2">
            <Notice tone="warning">{t('chargingReceipts.withdraw.confirm')}</Notice>
          </div>
          <Field
            label={t('chargingReceipts.withdrawalReason')}
            hint={t('chargingReceipts.withdraw.reasonHint')}
            className="sm:col-span-2"
          >
            {(fieldId) => (
              <Input
                id={fieldId}
                required
                maxLength={1000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            )}
          </Field>
        </FormDialog>
      )}
    </>
  )
}
