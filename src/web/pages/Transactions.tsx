import { useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Card, Notice } from '@/components/Card'
import { DataTable } from '@/components/DataTable'
import { PageTitle } from '@/components/PageTitle'
import { useSyncNow } from '@/components/SyncStatus'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'

/** The copied Transactions, and the button that syncs. */
export function Transactions() {
  const { t } = useTranslation()
  const format = useFormat()
  const failureText = useFailureText()
  const transactions = useQuery(api.transactions.list.queryOptions())
  const sync = useSyncNow()

  return (
    <>
      <PageTitle>{t('nav.transactions')}</PageTitle>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Button onClick={() => sync.mutate()} disabled={sync.isPending}>
          <RefreshCw className={sync.isPending ? 'animate-spin' : undefined} />
          {sync.isPending ? t('sync.running') : t('sync.run')}
        </Button>
        <p className="text-sm text-muted-foreground">{t('transactions.intro')}</p>
      </div>
      <div className="mb-5 space-y-2">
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
      <Card>
        <DataTable
          empty={transactions.isPending ? t('app.loading') : t('transactions.empty')}
          columns={[
            { label: t('transactions.start') },
            { label: t('transactions.end') },
            { label: t('transactions.station') },
            { label: t('transactions.authorization') },
            { label: t('transactions.meterStart'), align: 'right' },
            { label: t('transactions.meterStop'), align: 'right' },
            { label: t('transactions.quantity'), align: 'right' },
            { label: t('transactions.condition') },
          ]}
          rows={(transactions.data ?? []).map((transaction) => ({
            key: transaction.id,
            cells: [
              format.time(transaction.startedAt),
              transaction.endedAt ? format.time(transaction.endedAt) : '–',
              transaction.stationName ?? '–',
              transaction.label ?? t('transactions.noAuthorization'),
              transaction.meterStartWh === null ? '–' : format.reading(transaction.meterStartWh),
              transaction.meterStopWh === null ? '–' : format.reading(transaction.meterStopWh),
              transaction.quantity === null ? '–' : format.kwh(transaction.quantity),
              transaction.notPriceable ? (
                <span
                  key="condition"
                  className="rounded-md border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-900"
                >
                  {t('transactions.notPriceable')}
                </span>
              ) : (
                ''
              ),
            ],
          }))}
        />
        {transactions.data?.some((transaction) => transaction.notPriceable) && (
          <p className="mt-4 text-xs text-muted-foreground">{t('transactions.notPriceableHint')}</p>
        )}
      </Card>
    </>
  )
}
