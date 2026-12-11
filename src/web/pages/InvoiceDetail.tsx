import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { Card, Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { Field } from '@/components/Field'
import { useInvoiceStatusText } from '@/components/InvoiceList'
import { PageTitle } from '@/components/PageTitle'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useCancellationInvoiceName } from '@/lib/jurisdiction'
import { useFailureText } from '@/lib/refusal'
import { NotFound } from './NotFound.tsx'

/**
 * An issued Invoice or Cancellation Invoice as frozen: its lines and totals,
 * the stored PDF, the payment status and the cancellation.
 */
export function InvoiceDetail() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const format = useFormat()
  const statusText = useInvoiceStatusText()
  const cancellationInvoice = useCancellationInvoiceName()
  const invoice = useQuery(api.invoices.get.queryOptions({ id }, { retry: false }))

  if (invoice.isError) return <NotFound />
  if (!invoice.data) return <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
  const { data } = invoice
  if (data.state === 'draft') {
    return (
      <>
        <PageTitle>{t('invoices.draftOf', { name: data.customer.name })}</PageTitle>
        <Button asChild variant="outline">
          <Link to={`/invoicing-run/${data.id}`}>{t('invoices.review')}</Link>
        </Button>
      </>
    )
  }
  const isCancellation = data.kind === 'cancellationInvoice'
  const withFlatFee = data.lines.some((line) => (line.flatFeeCents ?? 0) !== 0)
  /** Under a Tax Regime without VAT there is one total, and no rate or tax amount. */
  const vat = data.taxRegime.chargesVat

  return (
    <>
      <PageTitle>
        {isCancellation ? cancellationInvoice : t('invoices.invoice')} {data.number}
      </PageTitle>
      <p className="-mt-3 mb-5 text-sm text-muted-foreground">
        <Link to={`/customers/${data.customerId}`} className="underline">
          {data.customer.name}
        </Link>{' '}
        · {t('customers.customerNumber')} {data.customer.customerNumber} ·{' '}
        {t('invoices.billingPeriod')} {format.day(data.period.from)} – {format.day(data.period.to)}
      </p>

      {data.cancelledBy && (
        <div className="mb-5">
          <Notice tone="warning">
            <p className="font-medium">
              {t('invoices.cancelledBy', {
                cancellationInvoice,
                number: data.cancelledBy.number,
                date: format.day(data.cancelledBy.issuedOn),
              })}{' '}
              <Link to={`/documents/${data.cancelledBy.id}`} className="underline">
                {t('invoices.showCancellationInvoice', { cancellationInvoice })}
              </Link>
            </p>
            <p className="mt-1">
              {t('invoices.cancellationReason')}: {data.cancelledBy.reason}
            </p>
          </Notice>
        </div>
      )}

      <Card>
        <dl className="grid max-w-xl grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
          <dt className="text-muted-foreground">{t('invoices.invoiceDate')}</dt>
          <dd>{data.issuedOn ? format.day(data.issuedOn) : '–'}</dd>
          <dt className="text-muted-foreground">
            {isCancellation ? t('invoices.cancelledByUser') : t('invoices.issuedByUser')}
          </dt>
          <dd>
            {data.issuedBy ?? '–'}
            {data.issuedAt && `, ${format.time(data.issuedAt)}`}
          </dd>
          <dt className="text-muted-foreground">{t('customers.documentLanguage')}</dt>
          <dd>{t(`language.${data.language}`)}</dd>
          <dt className="text-muted-foreground">{t('invoices.status.label')}</dt>
          <dd className={data.payment?.overdue ? 'font-medium text-destructive' : undefined}>
            {statusText(data)}
          </dd>
          {data.dueOn && !isCancellation && (
            <>
              <dt className="text-muted-foreground">{t('invoices.dueOn')}</dt>
              <dd>{format.day(data.dueOn)}</dd>
            </>
          )}
          {data.cancels && (
            <>
              <dt className="text-muted-foreground">{t('invoices.cancels')}</dt>
              <dd>
                <Link to={`/documents/${data.cancels.id}`} className="underline">
                  {data.cancels.number}
                </Link>{' '}
                ({format.day(data.cancels.issuedOn)})
              </dd>
              <dt className="text-muted-foreground">{t('invoices.cancellationReason')}</dt>
              <dd>{data.cancellationReason}</dd>
            </>
          )}
        </dl>
        <Button asChild variant="outline" className="mt-4">
          <a href={`/files/invoices/${data.id}/invoice.pdf`} target="_blank" rel="noreferrer">
            {t('invoices.openPdf')}
          </a>
        </Button>
      </Card>

      <Card title={t('invoices.lines')}>
        <DataTable
          empty={t('common.none')}
          columns={[
            { label: t('transactions.start') },
            { label: t('transactions.end') },
            { label: t('transactions.station') },
            { label: t('transactions.authorization') },
            { label: t('transactions.quantity'), align: 'right' },
            {
              label: t(vat ? 'invoices.unitPrice' : 'invoices.unitPriceWithoutVat'),
              align: 'right',
            },
            ...(withFlatFee
              ? [
                  {
                    label: t(vat ? 'invoices.flatFee' : 'invoices.flatFeeWithoutVat'),
                    align: 'right' as const,
                  },
                ]
              : []),
            { label: t(vat ? 'invoices.amount' : 'invoices.amountWithoutVat'), align: 'right' },
          ]}
          rows={data.lines.map((line) => ({
            key: line.transactionId,
            cells: [
              format.time(line.startedAt),
              line.endedAt ? format.time(line.endedAt) : '–',
              line.stationName,
              line.label,
              line.quantity === null ? '–' : format.kwh(line.quantity),
              line.unitPrice === null ? '–' : format.price(line.unitPrice),
              ...(withFlatFee ? [line.flatFeeCents ? format.money(line.flatFeeCents) : '–'] : []),
              line.amountCents === null ? '–' : format.money(line.amountCents),
            ],
          }))}
        />
        <dl className="ml-auto mt-4 grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
          <dt className="font-semibold">
            {t(vat ? 'invoices.total' : 'invoices.totalWithoutVat')}
          </dt>
          <dd className="text-right font-semibold">{format.money(data.totals.grossCents)}</dd>
          {data.totals.vatBreakdown.map((block) => (
            <div key={block.rateBasisPoints} className="contents">
              <dt>{t('invoices.includedVat', { rate: format.rate(block.rateBasisPoints) })}</dt>
              <dd className="text-right">{format.money(block.vatCents)}</dd>
            </div>
          ))}
          {vat && (
            <>
              <dt>{t('invoices.net')}</dt>
              <dd className="text-right">{format.money(data.totals.netCents)}</dd>
            </>
          )}
        </dl>
      </Card>

      {data.payment && <Payment key={data.payment.status} id={data.id} payment={data.payment} />}
      {data.state === 'issued' && !isCancellation && (
        <Cancel id={data.id} paid={data.payment?.status === 'paid'} />
      )}
    </>
  )
}

/** Today in the time zone of the instance, as `YYYY-MM-DD`. */
function useToday() {
  const timeZone = useQuery(api.session.me.queryOptions()).data?.timeZone
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date())
}

/** The payment status: set by hand, reversible, without amounts. */
function Payment({
  id,
  payment,
}: {
  id: string
  payment: { status: 'open' | 'paid'; overdue: boolean; paidOn: string | null; note: string }
}) {
  const { t } = useTranslation()
  const format = useFormat()
  const failureText = useFailureText()
  const today = useToday()
  const [paidOn, setPaidOn] = useState(today)
  const [note, setNote] = useState('')
  const markPaid = useMutation(api.invoices.markPaid.mutationOptions())
  const markOpen = useMutation(api.invoices.markOpen.mutationOptions())

  return (
    <Card title={t('invoices.payment.title')} intro={t('invoices.payment.intro')}>
      {payment.status === 'paid' ? (
        <div className="space-y-3 text-sm">
          <p>
            {t('invoices.payment.paidOn', {
              date: payment.paidOn ? format.day(payment.paidOn) : '',
            })}
            {payment.note && ` ${t('invoices.payment.note')}: ${payment.note}`}
          </p>
          <Button
            variant="outline"
            disabled={markOpen.isPending}
            onClick={() => markOpen.mutate({ id })}
          >
            {t('invoices.payment.markOpen')}
          </Button>
        </div>
      ) : (
        <form
          className="grid gap-4 sm:grid-cols-[auto_1fr_auto] sm:items-end"
          onSubmit={(event) => {
            event.preventDefault()
            markPaid.mutate({ id, paidOn, note })
          }}
        >
          {payment.overdue && (
            <div className="sm:col-span-3">
              <Notice tone="warning">{t('invoices.payment.overdueHint')}</Notice>
            </div>
          )}
          <Field label={t('invoices.payment.paidDate')}>
            {(fieldId) => (
              <Input
                id={fieldId}
                type="date"
                required
                value={paidOn}
                onChange={(event) => setPaidOn(event.target.value)}
              />
            )}
          </Field>
          <Field label={t('invoices.payment.noteOptional')}>
            {(fieldId) => (
              <Input
                id={fieldId}
                maxLength={200}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            )}
          </Field>
          <Button type="submit" disabled={markPaid.isPending}>
            {t('invoices.payment.markPaid')}
          </Button>
        </form>
      )}
      {(markPaid.isError || markOpen.isError) && (
        <div className="mt-3">
          <Notice tone="error">{failureText(markPaid.error ?? markOpen.error)}</Notice>
        </div>
      )}
    </Card>
  )
}

/** Cancelling: a mandatory reason, a warning, and the Cancellation Invoice is issued at once. */
function Cancel({ id, paid }: { id: string; paid: boolean }) {
  const { t } = useTranslation()
  const cancellationInvoice = useCancellationInvoiceName()
  const navigate = useNavigate()
  const failureText = useFailureText()
  const [confirming, setConfirming] = useState(false)
  const [reason, setReason] = useState('')
  const cancel = useMutation(
    api.invoices.cancel.mutationOptions({
      onSuccess: (cancellation) => navigate(`/documents/${cancellation.id}`),
    }),
  )

  return (
    <Card title={t('invoices.cancel.title')} intro={t('invoices.cancel.intro')}>
      {confirming ? (
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault()
            cancel.mutate({ id, reason })
          }}
        >
          {paid && <Notice tone="warning">{t('invoices.cancel.paidWarning')}</Notice>}
          <Notice tone="warning">{t('invoices.cancel.confirm', { cancellationInvoice })}</Notice>
          <Field label={t('invoices.cancellationReason')} hint={t('invoices.cancel.reasonHint')}>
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
          <div className="flex flex-wrap gap-3">
            <Button
              type="submit"
              variant="destructive"
              disabled={cancel.isPending || reason.trim() === ''}
            >
              {t('invoices.cancel.now')}
            </Button>
            <Button type="button" variant="outline" onClick={() => setConfirming(false)}>
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      ) : (
        <Button variant="outline" onClick={() => setConfirming(true)}>
          {t('invoices.cancel.action')}
        </Button>
      )}
      {cancel.isError && (
        <div className="mt-3">
          <Notice tone="error">{failureText(cancel.error)}</Notice>
        </div>
      )}
    </Card>
  )
}
