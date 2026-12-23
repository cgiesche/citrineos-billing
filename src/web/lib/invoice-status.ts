import { useTranslation } from 'react-i18next'
import { useCancellationInvoiceName } from '@/lib/jurisdiction'

type InvoiceStanding = {
  state: 'draft' | 'issued' | 'cancelled'
  kind: 'invoice' | 'cancellationInvoice'
  /** Absent on a Draft, a cancelled Invoice and a Cancellation Invoice. */
  payment: { status: 'open' | 'paid'; overdue: boolean } | null
}

/** What a page says of where an Invoice stands. */
export function useInvoiceStatusText() {
  const { t } = useTranslation()
  const cancellationInvoice = useCancellationInvoiceName()
  return (invoice: InvoiceStanding) => {
    if (invoice.state === 'draft') return t('invoices.draft')
    if (invoice.kind === 'cancellationInvoice') return cancellationInvoice
    if (invoice.state === 'cancelled') return t('invoices.status.cancelled')
    if (invoice.payment?.status === 'paid') return t('invoices.status.paid')
    return invoice.payment?.overdue ? t('invoices.status.overdue') : t('invoices.status.open')
  }
}
