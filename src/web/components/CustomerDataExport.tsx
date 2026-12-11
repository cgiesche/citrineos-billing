import { useTranslation } from 'react-i18next'
import { Card } from '@/components/Card'
import { Button } from '@/components/ui/button'

/**
 * Starts the per-Customer data export: the download of one ZIP with
 * everything the system holds about the Customer. The server builds the file
 * for the download and keeps nothing. An Archived Customer has it too.
 */
export function CustomerDataExport({ customerId }: { customerId: string }) {
  const { t } = useTranslation()
  return (
    <Card title={t('customerDataExport.title')} intro={t('customerDataExport.intro')}>
      <Button asChild variant="outline">
        <a
          href={`/files/customers/${customerId}/customer-data.zip`}
          // The server names the file; the attribute keeps the browser on the page.
          download
        >
          {t('customerDataExport.download')}
        </a>
      </Button>
    </Card>
  )
}
