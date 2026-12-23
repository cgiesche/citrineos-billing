import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/** What a list needs to know of the query its entries come from. */
export type ListQuery = {
  data: unknown
  isError: boolean
  isFetching: boolean
  refetch: () => unknown
}

/** The rows are on their way, or could not be read: nobody knows yet whether there are any. */
export function NotLoaded({ query }: { query: ListQuery }) {
  const { t } = useTranslation()
  if (query.isError) {
    return (
      <div className="space-y-3 px-4 py-10 text-center text-sm">
        <p role="alert" className="font-medium text-destructive">
          {t('table.failed')}
        </p>
        <Button
          variant="outline"
          size="sm"
          disabled={query.isFetching}
          onClick={() => query.refetch()}
        >
          {t('table.retry')}
        </Button>
      </div>
    )
  }
  return (
    <div className="space-y-4 px-4 py-4">
      <p role="status" className="sr-only">
        {t('app.loading')}
      </p>
      {['w-11/12', 'w-3/4', 'w-5/6'].map((width) => (
        <div
          key={width}
          aria-hidden
          className={cn('h-4 rounded bg-table-header motion-safe:animate-pulse', width)}
        />
      ))}
    </div>
  )
}
