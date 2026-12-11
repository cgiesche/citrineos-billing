import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DataTable } from '@/components/DataTable'
import { DiscrepancyBadge } from '@/components/Discrepancies'
import { useFormat } from '@/lib/format'

export type ChargingReceiptSummary = {
  id: string
  state: 'draft' | 'issued' | 'withdrawn'
  number: string | null
  period: { from: string; to: string }
  issuedOn: string | null
  customerId: string
  customerName: string
  customerNumber: number
  vehicleReference: string
  /** Absent with quantity only, which has no money total. */
  totalCents: number | null
  /** A Draft that cannot be issued yet: data is missing, or it has a blocked line. */
  issueBlocked: boolean
  /** A Draft with a blocked line. */
  blockedLine: boolean
  /** How many Discrepancies of the document are open. */
  openDiscrepancies: number
}

/**
 * Drafts and issued Charging Receipts as one table: a Draft leads to its
 * review, an issued one to its page and to its PDF. A withdrawn one stays
 * listed, marked as withdrawn. A Charging Receipt has no payment status.
 */
export function ChargingReceiptList({
  receipts,
  empty,
}: {
  receipts: ChargingReceiptSummary[]
  empty: string
}) {
  const { t } = useTranslation()
  const format = useFormat()
  return (
    <DataTable
      empty={empty}
      columns={[
        { label: t('chargingReceipts.number') },
        { label: t('chargingReceipts.date') },
        { label: t('invoices.customer') },
        { label: t('chargingReceipts.vehicle') },
        { label: t('chargingReceipts.receiptPeriod') },
        { label: t('chargingReceipts.total'), align: 'right' },
        { label: '' },
      ]}
      rows={receipts.map((receipt) => ({
        key: receipt.id,
        muted: receipt.state === 'withdrawn',
        cells: [
          receipt.state === 'draft' ? (
            <span key="draft">
              {t('invoices.draft')}
              {receipt.blockedLine && (
                <span className="ml-2 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                  {t('invoices.blockedLine')}
                </span>
              )}
            </span>
          ) : (
            <span key="number">
              <Link to={`/charging-receipts/${receipt.id}`} className="font-medium underline">
                {receipt.number}
              </Link>
              {receipt.state === 'withdrawn' && (
                <span className="ml-2 rounded-md border px-1.5 py-0.5 text-xs font-medium">
                  {t('chargingReceipts.withdrawn')}
                </span>
              )}
              <DiscrepancyBadge count={receipt.openDiscrepancies} />
            </span>
          ),
          receipt.issuedOn ? format.day(receipt.issuedOn) : '–',
          <Link key="customer" to={`/customers/${receipt.customerId}`} className="underline">
            {receipt.customerName} ({receipt.customerNumber})
          </Link>,
          receipt.vehicleReference || '–',
          `${format.day(receipt.period.from)} – ${format.day(receipt.period.to)}`,
          receipt.totalCents === null
            ? t('chargingReceipts.noTotal')
            : format.money(receipt.totalCents),
          receipt.state === 'draft' ? (
            <Link
              key="open"
              to={`/charging-receipts/${receipt.id}`}
              className="font-medium underline"
            >
              {t('invoices.review')}
            </Link>
          ) : (
            <a
              key="open"
              href={`/files/charging-receipts/${receipt.id}/charging-receipt.pdf`}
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
