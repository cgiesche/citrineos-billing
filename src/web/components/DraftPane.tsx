import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router'
import { Card, Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'

/**
 * The review of a Draft, the pane beside the list of Drafts: the preview with
 * its actions, Issue and delete, what is missing, and its lines and totals as
 * of now. A line can be removed and the Draft refreshed; nothing on it can be
 * edited, and there is no free-text line (spec sections 5.1 and 7.2).
 */
export function DraftPane({ id }: { id: string }) {
  const { t, i18n } = useTranslation()
  const language = i18n.resolvedLanguage === 'de' ? 'de' : 'en'
  const session = useQuery(api.session.me.queryOptions())
  const format = useFormat()
  const navigate = useNavigate()
  // The list of Drafts, with the period of a started run still in the address.
  const list = `/invoicing-run${useLocation().search}`
  const failureText = useFailureText()
  const invoice = useQuery(api.invoices.get.queryOptions({ id }, { retry: false }))
  const [confirming, setConfirming] = useState(false)
  const issue = useMutation(api.invoices.issue.mutationOptions({ onSuccess: () => navigate(list) }))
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

  // Once deleted, the Draft is gone before the browser has left this page.
  if (remove.isSuccess || issue.isSuccess || removeLine.data?.draftDeleted) return null
  if (invoice.isError) return <Notice tone="warning">{t('refusals.notFound')}</Notice>
  if (!invoice.data) return <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
  const { data } = invoice
  if (data.state !== 'draft') {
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
  // As on the Invoice: the flat fee has a column where a line has one.
  const withFlatFee = data.lines.some((line) => (line.flatFeeCents ?? 0) > 0)
  const previewUrl = `/files/invoices/${data.id}/preview.pdf`
  // What the preview shows of the Draft that can change on this page.
  const previewOf = `${data.lines.map((line) => line.amountCents).join(' ')} ${data.totals.grossCents}`
  // Under a Tax Regime without VAT there is one total, and no rate or tax amount anywhere.
  const { chargesVat } = data.taxRegime
  const operatorIdentifiers = (session.data?.jurisdiction.operatorTaxIdentifiers ?? [])
    .map(({ label }) => label[language])
    .join(' / ')
  const blocks = data.totals.vatBreakdown

  return (
    <>
      <h2 className="text-lg font-semibold tracking-tight">
        {t('invoices.draftOf', { name: data.customer.name })}
      </h2>
      <p className="mb-5 mt-1 text-sm text-muted-foreground">
        {t('customers.customerNumber')} {data.customer.customerNumber} ·{' '}
        {data.customer.customerReference && (
          <>
            {t('customers.customerReference')} {data.customer.customerReference} ·{' '}
          </>
        )}
        {t('invoices.billingPeriod')} {format.day(data.period.from)} – {format.day(data.period.to)}{' '}
        · {t('invoices.taxRegime')} {data.taxRegime.name[language]} ·{' '}
        {t('customers.documentLanguage')} {t(`language.${data.language}`)}
      </p>

      {blocked && (
        <div className="mb-5">
          <Notice tone="warning">
            <p className="font-medium">{t('invoices.issueBlocked')}</p>
            <ul className="mt-1 list-disc pl-5">
              {data.issueBlockedBy.map((blocker) => (
                <li key={blocker}>
                  {t(`invoices.blockers.${blocker}`, { identifiers: operatorIdentifiers })}{' '}
                  {blocker.startsWith('customer') && (
                    <Link to={`/customers/${data.customerId}`} className="underline">
                      {data.customer.name}
                    </Link>
                  )}
                  {(blocker.startsWith('operator') ||
                    blocker === 'paymentTerm' ||
                    blocker === 'referenceValueMissing') && (
                    <Link to="/settings" className="underline">
                      {t('nav.settings')}
                    </Link>
                  )}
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

      <Card>
        {confirming ? (
          <div className="space-y-3">
            <Notice tone="warning">{t('invoices.issueConfirm')}</Notice>
            <div className="flex flex-wrap gap-3">
              <Button disabled={issue.isPending} onClick={() => issue.mutate({ id })}>
                {t('invoices.issueNow')}
              </Button>
              <Button variant="outline" onClick={() => setConfirming(false)}>
                {t('common.cancel')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-3">
            <Button disabled={blocked} onClick={() => setConfirming(true)}>
              {t('invoices.issue')}
            </Button>
            <Button
              variant="outline"
              disabled={remove.isPending}
              onClick={() => remove.mutate({ id })}
            >
              {t('invoices.deleteDraft')}
            </Button>
          </div>
        )}
        {(issue.isError || remove.isError || removeLine.isError || refresh.isError) && (
          <div className="mt-3">
            <Notice tone="error">
              {failureText(issue.error ?? remove.error ?? removeLine.error ?? refresh.error)}
            </Notice>
          </div>
        )}
      </Card>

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

      <Card title={t('invoices.lines')}>
        <div className="overflow-x-auto">
          <DataTable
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
                label: chargesVat ? t('invoices.unitPrice') : t('invoices.unitPriceWithoutVat'),
                align: 'right',
              },
              ...(withFlatFee
                ? [
                    {
                      label: chargesVat ? t('invoices.flatFee') : t('invoices.flatFeeWithoutVat'),
                      align: 'right' as const,
                    },
                  ]
                : []),
              {
                label: chargesVat ? t('invoices.amount') : t('invoices.amountWithoutVat'),
                align: 'right',
              },
              { label: '' },
            ]}
            rows={data.lines.map((line) => ({
              key: line.transactionId,
              muted: line.amountCents === null,
              cells: [
                format.time(line.startedAt),
                line.endedAt ? format.time(line.endedAt) : '–',
                line.stationName,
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
                <Button
                  key="remove"
                  variant="outline"
                  size="sm"
                  disabled={removeLine.isPending}
                  onClick={() => removeLine.mutate({ id, transactionId: line.transactionId })}
                >
                  {t('invoices.removeLine')}
                </Button>,
              ],
            }))}
          />
        </div>
        <dl className="ml-auto mt-4 grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
          <dt className="font-semibold">
            {chargesVat ? t('invoices.total') : t('invoices.totalWithoutVat')}
          </dt>
          <dd className="text-right font-semibold">{format.money(data.totals.grossCents)}</dd>
          {chargesVat &&
            blocks.map((block) => {
              // As on the Invoice: with two VAT rates each has a block of its own.
              const rate = format.rate(block.rateBasisPoints)
              const several = blocks.length > 1
              return (
                <div key={block.rateBasisPoints} className="contents">
                  {several && (
                    <>
                      <dt>{t('invoices.grossAtRate', { rate })}</dt>
                      <dd className="text-right">{format.money(block.grossCents)}</dd>
                    </>
                  )}
                  <dt>{t('invoices.includedVat', { rate })}</dt>
                  <dd className="text-right">{format.money(block.vatCents)}</dd>
                  <dt>{several ? t('invoices.netAtRate', { rate }) : t('invoices.net')}</dt>
                  <dd className="text-right">{format.money(block.netCents)}</dd>
                </div>
              )
            })}
        </dl>
      </Card>
    </>
  )
}
