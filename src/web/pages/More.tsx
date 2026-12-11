import { useQuery } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { LogoutButton } from '@/components/LogoutButton'
import { PageTitle } from '@/components/PageTitle'
import { SyncStatus } from '@/components/SyncStatus'
import { secondaryEntries } from '@/layout/navigation'
import { api } from '@/lib/api'

/** Behind "More" on a phone: the entries the tab bar has no room for, the sync status and logout. */
export function More() {
  const { t } = useTranslation()
  const me = useQuery(api.session.me.queryOptions())
  return (
    <>
      <PageTitle>{t('nav.more')}</PageTitle>
      <ul className="divide-y rounded-lg border bg-background">
        {secondaryEntries.map((entry) => (
          <li key={entry.path}>
            <Link to={entry.path} className="flex items-center gap-3 px-4 py-3 text-sm font-medium">
              <entry.icon size={18} className="text-muted-foreground" />
              <span className="flex-1">{t(`nav.${entry.label}`)}</span>
              <ChevronRight size={16} className="text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-6 rounded-lg border bg-background px-4 py-3">
        <SyncStatus />
      </div>
      <div className="mt-6 flex items-center gap-3 rounded-lg border bg-background px-4 py-3">
        <div className="min-w-0 flex-1 text-sm">
          <div className="truncate font-medium">{me.data?.displayName}</div>
          {me.data?.email && <div className="truncate text-muted-foreground">{me.data.email}</div>}
        </div>
        <LogoutButton label={t('session.logout')} />
      </div>
    </>
  )
}
