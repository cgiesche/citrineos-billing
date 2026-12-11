import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { DataTable } from '@/components/DataTable'
import { useFormat } from '@/lib/format'

export type InvoiceSummary = {
  id: string
  state: 'draft' | 'issued'
  number: string | null
  period: { from: string; to: string }
  issuedOn: string | null
  customerId: string
  customerName: string
  customerNumber: number
  totalGrossCents: number
  /** A Draft with a blocked line. */
  blockedLine: boolean
}

/** Drafts and issued Invoices as one table: a Draft leads to its review, an Invoice to its PDF. */
export function InvoiceList({ invoices, empty }: { invoices: InvoiceSummary[]; empty: string }) {
  const { t } = useTranslation()
  const format = useFormat()
  return (
    <DataTable
      empty={empty}
      columns={[
        { label: t('invoices.number') },
        { label: t('invoices.invoiceDate') },
        { label: t('invoices.customer') },
        { label: t('invoices.billingPeriod') },
        { label: t('invoices.total'), align: 'right' },
        { label: '' },
      ]}
      rows={invoices.map((invoice) => ({
        key: invoice.id,
        cells: [
          invoice.number ?? (
            <span key="draft">
              {t('invoices.draft')}
              {invoice.blockedLine && (
                <span className="ml-2 rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                  {t('invoices.blockedLine')}
                </span>
              )}
            </span>
          ),
          invoice.issuedOn ? format.day(invoice.issuedOn) : '–',
          <Link key="customer" to={`/customers/${invoice.customerId}`} className="underline">
            {invoice.customerName} ({invoice.customerNumber})
          </Link>,
          `${format.day(invoice.period.from)} – ${format.day(invoice.period.to)}`,
          format.money(invoice.totalGrossCents),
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
