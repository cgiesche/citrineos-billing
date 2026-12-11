import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { BookkeepingExport } from '@/components/BookkeepingExport'
import { Card } from '@/components/Card'
import { ChargingReceiptList } from '@/components/ChargingReceiptList'
import { InvoiceList } from '@/components/InvoiceList'
import { PageTitle } from '@/components/PageTitle'
import { api } from '@/lib/api'

/** The issued Invoices, Cancellation Invoices and Charging Receipts, each with its stored PDF. */
export function Documents() {
  const { t } = useTranslation()
  const invoices = useQuery(api.invoices.list.queryOptions())
  const receipts = useQuery(api.chargingReceipts.list.queryOptions())
  return (
    <>
      <PageTitle>{t('nav.documents')}</PageTitle>
      <Card title={t('invoices.issued')}>
        <InvoiceList
          invoices={(invoices.data ?? []).filter((invoice) => invoice.state !== 'draft')}
          empty={invoices.isPending ? t('app.loading') : t('invoices.noIssued')}
        />
      </Card>
      <Card title={t('chargingReceipts.issued')}>
        <ChargingReceiptList
          receipts={(receipts.data ?? []).filter((receipt) => receipt.state !== 'draft')}
          empty={receipts.isPending ? t('app.loading') : t('chargingReceipts.noIssued')}
        />
      </Card>
      <BookkeepingExport />
    </>
  )
}
