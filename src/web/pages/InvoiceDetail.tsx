import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { Card, Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { Deliveries, SendAct } from '@/components/Deliveries'
import { ConfirmDialog, DialogText, FormDialog } from '@/components/Dialog'
import { Discrepancies } from '@/components/Discrepancies'
import { Facts } from '@/components/Facts'
import { Field } from '@/components/Field'
import { InvoiceTotals, priceLabels } from '@/components/InvoiceTotals'
import { PageHeader } from '@/components/PageHeader'
import { RowMenu } from '@/components/RowMenu'
import { StationOfLine } from '@/components/StationOfLine'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { useFormat, useToday } from '@/lib/format'
import { useInvoiceStatusText } from '@/lib/invoice-status'
import { useCancellationInvoiceName } from '@/lib/jurisdiction'
import { isGone, PageNotLoaded } from './PageNotLoaded.tsx'

/**
 * An issued Invoice or Cancellation Invoice as frozen, with its lines and
 * totals. The acts its state allows are in the head: the stored PDF, sending,
 * the payment status and the cancellation. A Draft opens in its review.
 */
export function InvoiceDetail() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const format = useFormat()
  const statusText = useInvoiceStatusText()
  const cancellationInvoice = useCancellationInvoiceName()
  const invoice = useQuery(api.invoices.get.queryOptions({ id }, { retry: false }))

  if (!invoice.data || isGone(invoice)) return <PageNotLoaded query={invoice} />
  const { data } = invoice
  if (data.state === 'draft') {
    // What was read before it was issued may still say that it is a Draft.
    if (invoice.isFetching) {
      return <p className="text-sm text-muted-foreground">{t('app.loading')}</p>
    }
    return <Navigate to={`/invoicing-run/${data.id}`} replace />
  }
  const isCancellation = data.kind === 'cancellationInvoice'
  const withFlatFee = data.lines.some((line) => (line.flatFeeCents ?? 0) !== 0)
  const labels = priceLabels(t, data.priceKind)

  return (
    <>
      <PageHeader
        title={`${isCancellation ? cancellationInvoice : t('invoices.invoice')} ${data.number}`}
        back={{ to: '/documents', label: t('nav.documents') }}
        details={
          <>
            <Link to={`/customers/${data.customerId}`} className="underline">
              {data.customer.name}
            </Link>{' '}
            · {t('customers.customerNumber')} {data.customer.customerNumber} ·{' '}
            {t('invoices.billingPeriod')} {format.day(data.period.from)} –{' '}
            {format.day(data.period.to)}
          </>
        }
      >
        <Button asChild variant="outline">
          <a href={`/files/invoices/${data.id}/invoice.pdf`} target="_blank" rel="noreferrer">
            {t('invoices.openPdf')}
          </a>
        </Button>
        <SendAct document={{ kind: 'invoice', id: data.id }} number={data.number ?? ''} />
        <Acts
          id={data.id}
          number={data.number ?? ''}
          paid={data.payment ? data.payment.status === 'paid' : undefined}
          cancellable={data.state === 'issued' && !isCancellation}
        />
      </PageHeader>

      {data.payment?.overdue && (
        <div className="mb-5">
          <Notice tone="warning">{t('invoices.payment.overdueHint')}</Notice>
        </div>
      )}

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
        <Facts
          facts={[
            {
              label: t('invoices.invoiceDate'),
              value: data.issuedOn ? format.day(data.issuedOn) : '–',
            },
            {
              label: isCancellation ? t('invoices.cancelledByUser') : t('invoices.issuedByUser'),
              value: `${data.issuedBy ?? '–'}${data.issuedAt ? `, ${format.time(data.issuedAt)}` : ''}`,
            },
            { label: t('customers.documentLanguage'), value: t(`language.${data.language}`) },
            {
              label: t('invoices.status.label'),
              value: (
                <span
                  className={data.payment?.overdue ? 'font-medium text-destructive' : undefined}
                >
                  {statusText(data)}
                </span>
              ),
            },
            data.payment?.paidOn && {
              label: t('invoices.payment.paidDate'),
              value: format.day(data.payment.paidOn),
            },
            data.payment?.note && { label: t('invoices.payment.note'), value: data.payment.note },
            data.dueOn &&
              !isCancellation && { label: t('invoices.dueOn'), value: format.day(data.dueOn) },
            data.cancels && {
              label: t('invoices.cancels'),
              value: (
                <>
                  {/* A purged Invoice is named, with nothing to open. */}
                  {data.cancels.id ? (
                    <Link to={`/documents/${data.cancels.id}`} className="underline">
                      {data.cancels.number}
                    </Link>
                  ) : (
                    data.cancels.number
                  )}{' '}
                  ({format.day(data.cancels.issuedOn)})
                </>
              ),
            },
            data.cancels && {
              label: t('invoices.cancellationReason'),
              value: data.cancellationReason,
            },
          ]}
        />
      </Card>

      <Discrepancies discrepancies={data.discrepancies} />

      <DataTable
        title={t('invoices.lines')}
        footer={<InvoiceTotals totals={data.totals} priceKind={data.priceKind} />}
        empty={t('common.none')}
        columns={[
          { label: t('transactions.position'), align: 'right' },
          { label: t('transactions.start') },
          { label: t('transactions.end') },
          { label: t('transactions.station') },
          { label: t('transactions.authorization') },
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
          { label: labels.amount, align: 'right' },
        ]}
        rows={data.lines.map((line, index) => ({
          key: line.transactionId,
          cells: [
            index + 1,
            format.time(line.startedAt),
            line.endedAt ? format.time(line.endedAt) : '–',
            <StationOfLine key="station" line={line} />,
            line.label,
            line.quantity === null ? '–' : format.kwh(line.quantity),
            line.unitPrice === null ? '–' : format.price(line.unitPrice),
            ...(withFlatFee ? [line.flatFeeCents ? format.money(line.flatFeeCents) : '–'] : []),
            line.amountCents === null ? '–' : format.money(line.amountCents),
          ],
        }))}
      />

      <Deliveries
        document={{ kind: 'invoice', id: data.id }}
        pdfPath={`/files/invoices/${data.id}/invoice.pdf`}
      />
    </>
  )
}

/**
 * The payment status, set by hand and reversible, and the cancellation, which
 * is behind the menu since it cannot be taken back.
 */
function Acts({
  id,
  number,
  paid,
  cancellable,
}: {
  id: string
  number: string
  /** Absent on what has no payment status. */
  paid: boolean | undefined
  cancellable: boolean
}) {
  const { t } = useTranslation()
  const [asking, setAsking] = useState<'markPaid' | 'markOpen' | 'cancel'>()
  const close = () => setAsking(undefined)
  const items = [
    paid === true && {
      label: t('invoices.payment.markOpen'),
      onSelect: () => setAsking('markOpen'),
    },
    cancellable && {
      label: t('invoices.cancel.action'),
      destructive: true,
      onSelect: () => setAsking('cancel'),
    },
  ].filter((item) => item !== false)
  return (
    <>
      {paid === false && (
        <Button variant="outline" onClick={() => setAsking('markPaid')}>
          {t('invoices.payment.markPaid')}
        </Button>
      )}
      {items.length > 0 && <RowMenu inHeader of={number} items={items} />}
      {asking === 'markPaid' && <PaidDialog id={id} onClose={close} />}
      {asking === 'markOpen' && <OpenAgainDialog id={id} onClose={close} />}
      {asking === 'cancel' && <CancelDialog id={id} paid={paid === true} onClose={close} />}
    </>
  )
}

/** Takes the payment back, and with it its day and note. */
function OpenAgainDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation()
  const markOpen = useMutation(api.invoices.markOpen.mutationOptions({ onSuccess: onClose }))
  return (
    <ConfirmDialog
      title={t('invoices.payment.markOpen')}
      submitLabel={t('invoices.payment.markOpen')}
      pending={markOpen.isPending}
      error={markOpen.error}
      onClose={onClose}
      onConfirm={() => markOpen.mutate({ id })}
    >
      <DialogText>{t('invoices.payment.markOpenConfirm')}</DialogText>
    </ConfirmDialog>
  )
}

/** The User declares an Invoice paid, on a day and with an optional note. */
function PaidDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation()
  const [paidOn, setPaidOn] = useState(useToday())
  const [note, setNote] = useState('')
  const markPaid = useMutation(api.invoices.markPaid.mutationOptions({ onSuccess: onClose }))
  return (
    <FormDialog
      title={t('invoices.payment.markPaid')}
      submitLabel={t('invoices.payment.markPaid')}
      pending={markPaid.isPending}
      error={markPaid.error}
      onClose={onClose}
      onSubmit={() => markPaid.mutate({ id, paidOn, note })}
    >
      <DialogText>{t('invoices.payment.intro')}</DialogText>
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
      <Field label={t('invoices.payment.note')} optional>
        {(fieldId) => (
          <Input
            id={fieldId}
            maxLength={200}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </Field>
    </FormDialog>
  )
}

/** Cancelling: a mandatory reason, a warning, and the Cancellation Invoice is issued at once. */
function CancelDialog({ id, paid, onClose }: { id: string; paid: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const cancellationInvoice = useCancellationInvoiceName()
  const navigate = useNavigate()
  const [reason, setReason] = useState('')
  const cancel = useMutation(
    api.invoices.cancel.mutationOptions({
      onSuccess: (cancellation) => navigate(`/documents/${cancellation.id}`),
    }),
  )

  return (
    <FormDialog
      title={t('invoices.cancel.title')}
      submitLabel={t('invoices.cancel.now')}
      destructive
      pending={cancel.isPending}
      disabled={reason.trim() === ''}
      error={cancel.error}
      onClose={onClose}
      onSubmit={() => cancel.mutate({ id, reason })}
    >
      <DialogText>{t('invoices.cancel.intro')}</DialogText>
      <div className="space-y-3 sm:col-span-2">
        {paid && <Notice tone="warning">{t('invoices.cancel.paidWarning')}</Notice>}
        <Notice tone="warning">{t('invoices.cancel.confirm', { cancellationInvoice })}</Notice>
      </div>
      <Field
        label={t('invoices.cancellationReason')}
        hint={t('invoices.cancel.reasonHint')}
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
  )
}
