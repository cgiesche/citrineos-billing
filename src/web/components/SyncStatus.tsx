import { useMutation, useQuery } from '@tanstack/react-query'
import { RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Notice } from '@/components/Card'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { useFormat } from '@/lib/format'
import { useFailureText } from '@/lib/refusal'

/** The background poll changes the status without the browser doing anything: ask again every minute. */
const useSyncStatus = () => useQuery({ ...api.sync.status.queryOptions(), refetchInterval: 60_000 })

/** "Sync now", wherever the button stands. */
export function useSyncNow() {
  const status = useSyncStatus()
  return useMutation({
    ...api.sync.run.mutationOptions(),
    // A refused sync has changed the status too: it now says why.
    onError: () => status.refetch(),
  })
}

/**
 * The sync status at the foot of the sidebar, and behind "More" on a phone:
 * when the last sync succeeded, who ran it (always the system) and "Sync now".
 */
export function SyncStatus() {
  const { t } = useTranslation()
  const format = useFormat()
  const failureText = useFailureText()
  const status = useSyncStatus()
  const sync = useSyncNow()

  return (
    <div className="space-y-2 text-xs">
      <div>
        <div className="text-muted-foreground">{t('sync.lastSuccess')}</div>
        <div className="font-medium">
          {status.data
            ? status.data.lastSuccessAt
              ? format.time(status.data.lastSuccessAt)
              : t('sync.never')
            : '…'}
          <span className="font-normal text-muted-foreground"> · {t('sync.bySystem')}</span>
        </div>
      </div>
      <Button
        variant="outline"
        size="sm"
        className="w-full"
        onClick={() => sync.mutate()}
        disabled={sync.isPending}
      >
        <RefreshCw className={sync.isPending ? 'animate-spin' : undefined} />
        {sync.isPending ? t('sync.running') : t('sync.run')}
      </Button>
      {sync.isError && (
        <p role="alert" className="text-destructive">
          {failureText(sync.error)}
        </p>
      )}
      {sync.isSuccess && (
        <p role="status" className="text-muted-foreground">
          {t('sync.done', {
            count: sync.data.transactions,
            authorizations: sync.data.authorizations,
            stations: sync.data.stations,
          })}
        </p>
      )}
    </div>
  )
}

/**
 * The warnings about the sync, above every page: stopped by a schema
 * mismatch, failed, or the last success older than 24 hours.
 */
export function SyncWarnings() {
  const { t } = useTranslation()
  const format = useFormat()
  const { data } = useSyncStatus()
  if (!data || (!data.problem && !data.stale)) return null

  return (
    <div className="mb-5 space-y-2">
      {data.problem?.kind === 'schemaMismatch' && (
        <Notice tone="error">
          {t('sync.schemaMismatch', { missing: data.problem.missing.join(', ') })}
        </Notice>
      )}
      {data.problem?.kind === 'failed' && (
        <Notice tone="error">
          {t('sync.failed', {
            time: format.time(data.problem.at),
            message: data.problem.message,
          })}
        </Notice>
      )}
      {data.stale && <Notice tone="warning">{t('sync.stale')}</Notice>}
    </div>
  )
}
