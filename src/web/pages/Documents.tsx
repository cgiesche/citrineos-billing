import { useTranslation } from 'react-i18next'
import { BookkeepingExport } from '@/components/BookkeepingExport'
import { DocumentTable } from '@/components/DocumentTable'
import { PageHeader } from '@/components/PageHeader'

/**
 * The issued Invoices, Cancellation Invoices and Charging Receipts as one
 * table; a tile of the Overview leads here with a filter.
 */
export function Documents() {
  const { t } = useTranslation()
  return (
    <>
      <PageHeader title={t('nav.documents')}>
        <BookkeepingExport />
      </PageHeader>
      <DocumentTable title={t('nav.documents')} empty={t('documents.empty')} />
    </>
  )
}
