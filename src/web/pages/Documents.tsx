import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Card } from '@/components/Card'
import { InvoiceList } from '@/components/InvoiceList'
import { PageTitle } from '@/components/PageTitle'
import { api } from '@/lib/api'

/** The issued Invoices and Cancellation Invoices, each with its stored PDF. */
export function Documents() {
  const { t } = useTranslation()
  const invoices = useQuery(api.invoices.list.queryOptions())
  return (
    <>
      <PageTitle>{t('nav.documents')}</PageTitle>
      <Card title={t('invoices.issued')}>
        <InvoiceList
          invoices={(invoices.data ?? []).filter((invoice) => invoice.state !== 'draft')}
          empty={invoices.isPending ? t('app.loading') : t('invoices.noIssued')}
        />
      </Card>
    </>
  )
}
