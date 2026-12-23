import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { Card, Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { ConfirmDialog } from '@/components/Dialog'
import { InvoiceTotals, priceLabels } from '@/components/InvoiceTotals'
import { PageHeader } from '@/components/PageHeader'
import { RowMenu } from '@/components/RowMenu'
import { SettingsLink } from '@/components/SettingsLink'
import { StationOfLine } from '@/components/StationOfLine'
import { Button } from '@/components/ui/button'
import { useDeletion } from '@/components/useDeletion'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { rememberIssued } from '@/lib/just-issued'
import { useFailureText } from '@/lib/refusal'
import type { Pane } from '../pages/ChargingReceiptDetail.tsx'

/**
 * The review of a Draft, the pane beside the list of Drafts: the preview with
 * its actions, Issue and delete, what is missing, and its lines and totals as
 * of now. A line can be removed and the Draft refreshed; nothing on it can be
 * edited, and there is no free-text line (spec sections 5.1 and 7.2).
 */
export function DraftPane({ id, list, next, onIssued }: Pane & { id: string }) {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage === 'de' ? 'de' : 'en'
  const session = useQuery(api.session.me.queryOptions())
  const format = useFormat()
  const navigate = useNavigate()
  const failureText = useFailureText()
  const invoice = useQuery(api.invoices.get.queryOptions({ id }, { retry: false }))
  const [confirming, setConfirming] = useState(false)
  const issue = useMutation(
    api.invoices.issue.mutationOptions({
      // "Send all" of the Invoicing run covers it.
      onSuccess: () => rememberIssued([{ kind: 'invoice', id }]),
    }),
  )
  const remove = useMutation(
    api.invoices.deleteDraft.mutationOptions({ onSuccess: () => navigate(list) }),
  )

  const removeLine = useMutation(
    api.invoices.removeLine.mutationOptions({
      // The Draft went with its last line.
      onSuccess: ({ draftDeleted }) => draftDeleted && navigate(list),
    }),
  )
  const refresh = useMutation(api.invoices.refresh.mutationOptions())
  const deletion = useDeletion()

  // Once deleted, the Draft is gone before the browser has left this page.
  if (remove.isSuccess || issue.isSuccess || removeLine.data?.draftDeleted) return null
  if (invoice.isError) return <Notice tone="warning">{t('refusals.notFound')}</Notice>
  if (!invoice.data) return <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
  const { data } = invoice
  // While it is being issued, the pane stays as it is until the next one opens.
  if (data.state !== 'draft' && !issue.isPending) {
    return (
      <>
        <h2 className="mb-3 text-lg font-semibold tracking-tight">{data.number}</h2>
        <Notice tone="warning">{t('refusals.notADraft')}</Notice>
        <Button asChild variant="outline" className="mt-4">
          <Link to="/documents">{t('nav.documents')}</Link>
        </Button>
      </>
    )
  }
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
  // As on the Invoice: the flat fee has a column where a line has one.
  const withFlatFee = data.lines.some((line) => (line.flatFeeCents ?? 0) > 0)
  const previewUrl = `/files/invoices/${data.id}/preview.pdf`
  // What the preview shows of the Draft that can change on this page.
  const previewOf = `${data.lines.map((line) => line.amountCents).join(' ')} ${data.totals.grossCents}`
  const operatorIdentifiers = (session.data?.jurisdiction.operatorTaxIdentifiers ?? [])
    .map(({ label }) => label[language])
    .join(' / ')
  const labels = priceLabels(t, data.priceKind)
  const title = t('invoices.draftOf', { name: data.customer.name })

  return (
    <>
      <PageHeader
        level={2}
        title={title}
        details={
          <>
            {t('customers.customerNumber')} {data.customer.customerNumber} ·{' '}
            {data.customer.customerReference && (
              <>
                {t('customers.customerReference')} {data.customer.customerReference} ·{' '}
              </>
            )}
            {t('invoices.billingPeriod')} {format.day(data.period.from)} –{' '}
            {format.day(data.period.to)} · {t('invoices.taxRegime')} {data.taxRegime.name[language]}
            {data.priceKind && <> · {t(`invoices.priceKinds.${data.priceKind}`)}</>} ·{' '}
            {t('customers.documentLanguage')} {t(`language.${data.language}`)}
          </>
        }
      >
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
      </PageHeader>

      {(removeLine.isError || refresh.isError) && (
        <div className="mb-5">
          <Notice tone="error">{failureText(removeLine.error ?? refresh.error)}</Notice>
        </div>
      )}

      {blocked && (
        <div className="mb-5">
          <Notice tone="warning">
            <p className="font-medium">{t('invoices.issueBlocked')}</p>
            <ul className="mt-1 list-disc pl-5">
              {data.issueBlockedBy.map((blocker) => (
                <li key={blocker}>
                  {t(`invoices.blockers.${blocker}`, { identifiers: operatorIdentifiers })}{' '}
                  {blocker.startsWith('customer') && (
                    <Link to={`/customers/${data.customerId}/master-data`} className="underline">
                      {data.customer.name}
                    </Link>
                  )}
                  {(blocker.startsWith('operator') ||
                    blocker === 'paymentTerm' ||
                    blocker === 'referenceValueMissing') && <SettingsLink blocker={blocker} />}
                  {blocker === 'referenceValueMissing' && (
                    <ul className="mt-1 list-disc pl-5">
                      {data.missingReferenceValues.map((missing) => (
                        <li key={`${missing.series} ${missing.day}`}>
                          {t('invoices.missingReferenceValue', {
                            name: missing.name[language],
                            day: format.day(missing.day),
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

      {data.refreshable > 0 && (
        <div className="mb-5">
          <Notice tone="warning">
            <p>{t('invoices.refreshHint', { count: data.refreshable })}</p>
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

      <Card title={t('invoices.preview')} intro={t('invoices.previewHint')}>
        {/* Rendered anew when the Draft has changed; a phone opens it by the link. */}
        <iframe
          key={previewOf}
          src={previewUrl}
          title={t('run.previewOf', { name: data.customer.name })}
          className="mb-3 hidden h-[70vh] w-full rounded-md border md:block"
        />
        <Button asChild variant="outline">
          <a href={previewUrl} target="_blank" rel="noreferrer">
            {t('invoices.openPreview')}
          </a>
        </Button>
      </Card>

      <DataTable
        title={t('invoices.lines')}
        footer={<InvoiceTotals totals={data.totals} priceKind={data.priceKind} />}
        empty={t('common.none')}
        columns={[
          { label: t('transactions.start') },
          { label: t('transactions.end') },
          { label: t('transactions.station') },
          { label: t('transactions.authorization') },
          { label: t('transactions.meterStart'), align: 'right' },
          { label: t('transactions.meterStop'), align: 'right' },
          { label: t('transactions.quantity'), align: 'right' },
          {
            label: labels.unitPrice,
            align: 'right',
          },
          ...(withFlatFee
            ? [
                {
                  label: labels.flatFee,
                  align: 'right' as const,
                },
              ]
            : []),
          {
            label: labels.amount,
            align: 'right',
          },
        ]}
        rows={data.lines.map((line) => ({
          key: line.transactionId,
          muted: line.amountCents === null,
          cells: [
            format.time(line.startedAt),
            line.endedAt ? format.time(line.endedAt) : '–',
            <StationOfLine key="station" line={line} />,
            line.label,
            line.meterStartWh === null ? '–' : format.reading(line.meterStartWh),
            line.meterStopWh === null ? '–' : format.reading(line.meterStopWh),
            line.quantity === null ? '–' : format.kwh(line.quantity),
            line.unitPrice === null ? '–' : format.price(line.unitPrice),
            ...(withFlatFee ? [line.flatFeeCents ? format.money(line.flatFeeCents) : '–'] : []),
            line.amountCents === null ? (
              <span key="blocked" className="block max-w-xs text-xs font-medium text-amber-900">
                {line.blockedBy?.reason === 'held'
                  ? t('invoices.blockedHeld', {
                      reason: t(`transactions.holdReasons.${line.blockedBy.hold}`),
                    })
                  : t('invoices.blockedNoPrice')}
              </span>
            ) : (
              format.money(line.amountCents)
            ),
          ],
          menu: {
            of: format.time(line.startedAt),
            items: [
              {
                label: t('invoices.removeLine'),
                destructive: true,
                disabled: removeLine.isPending,
                onSelect: () => removeLineOf(line.transactionId),
              },
            ],
          },
        }))}
      />
      {confirming && (
        <ConfirmDialog
          title={t('invoices.issueTitle', { name: data.customer.name })}
          submitLabel={t('invoices.issueNow')}
          pending={issue.isPending}
          error={issue.error}
          onClose={() => setConfirming(false)}
          onConfirm={() =>
            issue.mutate(
              { id },
              {
                onSuccess: ({ number }) => {
                  onIssued(number)
                  navigate(next)
                },
              },
            )
          }
        >
          <div className="sm:col-span-2">
            <Notice tone="warning">{t('invoices.issueConfirm')}</Notice>
          </div>
        </ConfirmDialog>
      )}
      {deletion.dialog}
    </>
  )
}
