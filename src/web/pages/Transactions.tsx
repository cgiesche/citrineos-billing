import { RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Notice } from '@/components/Card'
import { PageHeader } from '@/components/PageHeader'
import { useSyncNow } from '@/components/SyncStatus'
import { TransactionTable } from '@/components/TransactionTable'
import { Button } from '@/components/ui/button'
import { useFailureText } from '@/lib/refusal'

/** The copied Transactions, and the button that syncs. A link can name what the list shows. */
export function Transactions() {
  const { t } = useTranslation()
  const failureText = useFailureText()
  const sync = useSyncNow()
  return (
    <>
      <PageHeader title={t('nav.transactions')}>
        <Button variant="outline" onClick={() => sync.mutate()} disabled={sync.isPending}>
          <RefreshCw className={sync.isPending ? 'animate-spin' : undefined} />
          {sync.isPending ? t('sync.running') : t('sync.run')}
        </Button>
      </PageHeader>
      <div className="mb-5 space-y-2 empty:hidden">
        {sync.isError && <Notice tone="error">{failureText(sync.error)}</Notice>}
        {sync.isSuccess && (
          <Notice tone="success">
            {t('sync.done', {
              count: sync.data.transactions,
              authorizations: sync.data.authorizations,
              stations: sync.data.stations,
            })}
          </Notice>
        )}
      </div>
      <TransactionTable title={t('nav.transactions')} />
    </>
  )
}
