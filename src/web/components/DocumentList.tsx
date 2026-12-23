import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DataTable, type DataTableProps } from '@/components/DataTable'
import { DiscrepancyBadge } from '@/components/Discrepancies'
import { useFormat } from '@/lib/format'
import { useCancellationInvoiceName } from '@/lib/jurisdiction'

/** An issued document, as the API lists it. */
export type DocumentSummary = {
  type: 'invoice' | 'cancellationInvoice' | 'chargingReceipt'
  id: string
  number: string
  status: 'open' | 'paid' | 'cancelled' | 'issued' | 'withdrawn'
  /** An open Invoice whose due date has passed. */
  overdue: boolean
  issuedOn: string
  customerId: string
  customerName: string
  customerNumber: number
  period: { from: string; to: string }
  /** Absent on a Charging Receipt with quantity only. */
  totalCents: number | null
  openDiscrepancies: number
}

/** Where the detail page and the stored PDF of a document are. */
function placesOf(document: Pick<DocumentSummary, 'type' | 'id'>) {
  return document.type === 'chargingReceipt'
    ? {
        page: `/charging-receipts/${document.id}`,
        pdf: `/files/charging-receipts/${document.id}/charging-receipt.pdf`,
      }
    : { page: `/documents/${document.id}`, pdf: `/files/invoices/${document.id}/invoice.pdf` }
}

/**
 * Issued Invoices, Cancellation Invoices and Charging Receipts as one table:
 * each leads to its page and to its PDF, and carries a badge while it has an
 * open Discrepancy. A cancelled or withdrawn document is greyed.
 */
export function DocumentList({
  documents,
  ...table
}: {
  documents: DocumentSummary[]
} & Omit<DataTableProps, 'columns' | 'rows'>) {
  const { t } = useTranslation()
  const format = useFormat()
  const cancellationInvoice = useCancellationInvoiceName()
  const statusText = (document: DocumentSummary) => {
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
        { label: t('invoices.customer') },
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
            <span key="number">
              <Link to={places.page} className="font-medium underline">
                {document.number}
              </Link>
              <DiscrepancyBadge count={document.openDiscrepancies} />
            </span>,
            document.type === 'cancellationInvoice'
              ? cancellationInvoice
              : t(`documents.types.${document.type}`),
            format.day(document.issuedOn),
            <Link key="customer" to={`/customers/${document.customerId}`} className="underline">
              {document.customerName} ({document.customerNumber})
            </Link>,
            `${format.day(document.period.from)} – ${format.day(document.period.to)}`,
            document.totalCents === null
              ? t('chargingReceipts.noTotal')
              : format.money(document.totalCents),
            <span key="status" className={document.overdue ? 'font-medium text-destructive' : ''}>
              {statusText(document)}
            </span>,
            <a
              key="pdf"
              href={places.pdf}
              target="_blank"
              rel="noreferrer"
              className="font-medium underline"
            >
              {t('invoices.openPdf')}
            </a>,
          ],
        }
      })}
    />
  )
}
