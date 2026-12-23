import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Badge } from '@/components/Badge'
import { DataTable, type DataTableProps } from '@/components/DataTable'
import { DiscrepancyBadge } from '@/components/Discrepancies'
import { useFormat } from '@/lib/format'
import { useCancellationInvoiceName } from '@/lib/jurisdiction'
import type { PriceKind } from '../../shared/price-kind.ts'

/** A document, as the API lists it. */
export type DocumentSummary = {
  type: 'invoice' | 'cancellationInvoice' | 'chargingReceipt'
  id: string
  /** Absent on a Draft, as is its day of Issue. */
  number: string | null
  status: 'draft' | 'open' | 'paid' | 'cancelled' | 'issued' | 'withdrawn'
  /** An open Invoice whose due date has passed. */
  overdue: boolean
  issuedOn: string | null
  customerId: string
  customerName: string
  customerNumber: number
  period: { from: string; to: string }
  /** Absent on a Charging Receipt with quantity only. */
  totalCents: number | null
  priceKind: PriceKind | null
  /** Of a Charging Receipt: the vehicle it names. */
  vehicleReference: string | null
  /** A Draft with a blocked line. */
  blockedLine: boolean
  openDiscrepancies: number
}

/** Where the page and the stored PDF of a document are; the page of an Invoice Draft is its review. */
function placesOf({ type, id, status }: Pick<DocumentSummary, 'type' | 'id' | 'status'>) {
  if (type === 'chargingReceipt') {
    return {
      page: `/charging-receipts/${id}`,
      pdf: `/files/charging-receipts/${id}/charging-receipt.pdf`,
    }
  }
  return {
    page: status === 'draft' ? `/invoicing-run/${id}` : `/documents/${id}`,
    pdf: `/files/invoices/${id}/invoice.pdf`,
  }
}

/**
 * Invoices, Cancellation Invoices and Charging Receipts as one table: each
 * leads to its page and to its PDF, and carries a badge while it has an open
 * Discrepancy. A Draft leads to its review. A cancelled or withdrawn document
 * is greyed.
 */
export function DocumentList({
  documents,
  ofCustomer = false,
  ...table
}: {
  documents: DocumentSummary[]
  /** All of them are of the Customer on whose page the list stands. */
  ofCustomer?: boolean
} & Omit<DataTableProps, 'columns' | 'rows'>) {
  const { t } = useTranslation()
  const format = useFormat()
  const cancellationInvoice = useCancellationInvoiceName()
  const statusText = (document: DocumentSummary) => {
    if (document.status === 'draft') return t('invoices.draft')
    if (document.status === 'withdrawn') return t('chargingReceipts.withdrawn')
    if (document.status === 'issued') return t('documents.issued')
    if (document.overdue) return t('invoices.status.overdue')
    return t(`invoices.status.${document.status}`)
  }
  return (
    <DataTable
      {...table}
      columns={[
        { label: t('documents.number') },
        { label: t('documents.type') },
        { label: t('documents.date') },
        ...(ofCustomer ? [] : [{ label: t('invoices.customer') }]),
        { label: t('documents.period') },
        { label: t('documents.total'), align: 'right' },
        { label: t('invoices.status.label') },
        { label: '' },
      ]}
      rows={documents.map((document) => {
        const places = placesOf(document)
        return {
          key: document.id,
          muted: document.status === 'cancelled' || document.status === 'withdrawn',
          cells: [
            document.status === 'draft' ? (
              <span key="draft">
                {t('invoices.draft')}
                {document.priceKind && (
                  <Badge className="ml-2">{t(`invoices.priceKinds.${document.priceKind}`)}</Badge>
                )}
                {document.blockedLine && (
                  <Badge tone="warning" className="ml-2">
                    {t('invoices.blockedLine')}
                  </Badge>
                )}
              </span>
            ) : (
              <span key="number">
                <Link to={places.page} className="font-medium underline">
                  {document.number}
                </Link>
                <DiscrepancyBadge count={document.openDiscrepancies} />
              </span>
            ),
            <span key="type">
              {document.type === 'cancellationInvoice'
                ? cancellationInvoice
                : t(`documents.types.${document.type}`)}
              {/* What tells the Charging Receipts of one Customer and period apart. */}
              {ofCustomer && document.vehicleReference && (
                <span className="block text-xs text-muted-foreground">
                  {document.vehicleReference}
                </span>
              )}
            </span>,
            document.issuedOn ? format.day(document.issuedOn) : '–',
            ...(ofCustomer
              ? []
              : [
                  <Link
                    key="customer"
                    to={`/customers/${document.customerId}`}
                    className="underline"
                  >
                    {document.customerName} ({document.customerNumber})
                  </Link>,
                ]),
            `${format.day(document.period.from)} – ${format.day(document.period.to)}`,
            document.totalCents === null
              ? t('chargingReceipts.noTotal')
              : format.money(document.totalCents),
            <span key="status" className={document.overdue ? 'font-medium text-destructive' : ''}>
              {statusText(document)}
            </span>,
            document.status === 'draft' ? (
              <Link key="review" to={places.page} className="font-medium underline">
                {t('invoices.review')}
              </Link>
            ) : (
              <a
                key="pdf"
                href={places.pdf}
                target="_blank"
                rel="noreferrer"
                className="font-medium underline"
              >
                {t('invoices.openPdf')}
              </a>
            ),
          ],
        }
      })}
    />
  )
}
