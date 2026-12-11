import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DataTable } from '@/components/DataTable'
import { DiscrepancyBadge } from '@/components/Discrepancies'
import { useFormat } from '@/lib/format'
import { useCancellationInvoiceName } from '@/lib/jurisdiction'
import type { PriceKind } from '../../shared/price-kind.ts'

export type InvoiceSummary = {
  id: string
  state: 'draft' | 'issued' | 'cancelled'
  kind: 'invoice' | 'cancellationInvoice'
  /** Absent on a Draft, a cancelled Invoice and a Cancellation Invoice. */
  payment: { status: 'open' | 'paid'; overdue: boolean } | null
  number: string | null
  period: { from: string; to: string }
  issuedOn: string | null
  customerId: string
  customerName: string
  customerNumber: number
  totalGrossCents: number
  /** Gross or net prices; none under a Tax Regime without VAT. */
  priceKind: PriceKind | null
  /** A Draft that cannot be issued yet: data is missing, or it has a blocked line. */
  issueBlocked: boolean
  /** A Draft with a blocked line. */
  blockedLine: boolean
  /** How many Discrepancies of the document are open. */
  openDiscrepancies: number
}

/** What a list or a page says of where a document stands. */
export function useInvoiceStatusText() {
  const { t } = useTranslation()
  const cancellationInvoice = useCancellationInvoiceName()
  return (invoice: Pick<InvoiceSummary, 'state' | 'kind' | 'payment'>) => {
    if (invoice.state === 'draft') return t('invoices.draft')
    if (invoice.kind === 'cancellationInvoice') return cancellationInvoice
    if (invoice.state === 'cancelled') return t('invoices.status.cancelled')
    if (invoice.payment?.status === 'paid') return t('invoices.status.paid')
    return invoice.payment?.overdue ? t('invoices.status.overdue') : t('invoices.status.open')
  }
}

/**
 * Drafts, issued Invoices and Cancellation Invoices as one table: a Draft
 * leads to its review, an issued document to its page and to its PDF.
 */
export function InvoiceList({ invoices, empty }: { invoices: InvoiceSummary[]; empty: string }) {
  const { t } = useTranslation()
  const format = useFormat()
  const statusText = useInvoiceStatusText()
  return (
    <DataTable
      empty={empty}
      columns={[
        { label: t('invoices.number') },
        { label: t('invoices.invoiceDate') },
        { label: t('invoices.customer') },
        { label: t('invoices.billingPeriod') },
        { label: t('invoices.total'), align: 'right' },
        { label: t('invoices.status.label') },
        { label: '' },
      ]}
      rows={invoices.map((invoice) => ({
        key: invoice.id,
        muted: invoice.state === 'cancelled',
        cells: [
          invoice.state === 'draft' ? (
            <span key="draft">
              {t('invoices.draft')}
              {invoice.priceKind && (
                <span className="ml-2 rounded-md border px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                  {t(`invoices.priceKinds.${invoice.priceKind}`)}
                </span>
              )}
              {invoice.blockedLine && (
                <span className="ml-2 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                  {t('invoices.blockedLine')}
                </span>
              )}
            </span>
          ) : (
            <span key="number">
              <Link to={`/documents/${invoice.id}`} className="font-medium underline">
                {invoice.number}
              </Link>
              <DiscrepancyBadge count={invoice.openDiscrepancies} />
            </span>
          ),
          invoice.issuedOn ? format.day(invoice.issuedOn) : '–',
          <Link key="customer" to={`/customers/${invoice.customerId}`} className="underline">
            {invoice.customerName} ({invoice.customerNumber})
          </Link>,
          `${format.day(invoice.period.from)} – ${format.day(invoice.period.to)}`,
          format.money(invoice.totalGrossCents),
          <span
            key="status"
            className={invoice.payment?.overdue ? 'font-medium text-destructive' : undefined}
          >
            {statusText(invoice)}
          </span>,
          invoice.state === 'draft' ? (
            <Link key="open" to={`/invoicing-run/${invoice.id}`} className="font-medium underline">
              {t('invoices.review')}
            </Link>
          ) : (
            <a
              key="open"
              href={`/files/invoices/${invoice.id}/invoice.pdf`}
              target="_blank"
              rel="noreferrer"
              className="font-medium underline"
            >
              {t('invoices.openPdf')}
            </a>
          ),
        ],
      }))}
    />
  )
}
