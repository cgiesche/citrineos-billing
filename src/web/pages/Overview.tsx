import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Card } from '@/components/Card'
import { DocumentList } from '@/components/DocumentList'
import { UnassignedList } from '@/components/UnassignedList'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

const tiles = [
  // The Unassigned list is on this page, below the tiles.
  { name: 'unassignedTransactions', to: '#unassigned' },
  { name: 'heldTransactions', to: '/transactions?condition=held' },
  { name: 'draftsToReview', to: '/invoicing-run' },
  { name: 'openInvoices', to: '/documents?filter=open' },
  { name: 'documentsToCheck', to: '/documents?filter=toCheck' },
  // Shown only when there are any (spec section 14.1).
  {
    name: 'transactionsOfArchivedCustomers',
    to: '/transactions?condition=ofArchivedCustomer',
    onlyWithAny: true,
  },
] as const

/**
 * A count tile: how many items of one kind wait, linking to where they are
 * handled. It stands out while there are any.
 */
function Tile({ label, count, to }: { label: string; count: number | undefined; to: string }) {
  const className = cn(
    'flex flex-col rounded-lg border bg-background p-4 hover:bg-accent',
    count !== undefined && count > 0 && 'border-amber-300 bg-amber-50 hover:bg-amber-100',
  )
  const content = (
    <>
      <span className="text-2xl font-semibold tabular-nums tracking-tight">{count ?? '–'}</span>
      <span className="text-sm text-muted-foreground">{label}</span>
    </>
  )
  // A place on this page is a plain link: the browser scrolls to it.
  return to.startsWith('#') ? (
    <a href={to} className={className}>
      {content}
    </a>
  ) : (
    <Link to={to} className={className}>
      {content}
    </Link>
  )
}

/**
 * The Overview (spec section 14.1): "Create Drafts" as the primary action,
 * the count tiles of what needs attention, the Unassigned list and the
 * documents issued most recently.
 */
export function Overview() {
  const { t } = useTranslation()
  const overview = useQuery(api.documents.overview.queryOptions())
  const counts = overview.data?.counts
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{t('nav.overview')}</h1>
        <Button asChild>
          <Link to="/invoicing-run">{t('run.createDrafts')}</Link>
        </Button>
      </div>
      <ul
        aria-label={t('overview.tilesLabel')}
        className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5"
      >
        {tiles
          .filter((tile) => !('onlyWithAny' in tile) || (counts?.[tile.name] ?? 0) > 0)
          .map((tile) => (
            <li key={tile.name} className="contents">
              <Tile
                label={t(`overview.tiles.${tile.name}`)}
                count={counts?.[tile.name]}
                to={tile.to}
              />
            </li>
          ))}
      </ul>
      <div id="unassigned" className="scroll-mt-4">
        <UnassignedList />
      </div>
      <Card title={t('overview.recentlyIssued')}>
        <DocumentList
          documents={overview.data?.recentlyIssued ?? []}
          empty={overview.isPending ? t('app.loading') : t('documents.empty')}
        />
        <p className="mt-4 text-sm">
          <Link to="/documents" className="font-medium underline">
            {t('overview.allDocuments')}
          </Link>
        </p>
      </Card>
    </>
  )
}
