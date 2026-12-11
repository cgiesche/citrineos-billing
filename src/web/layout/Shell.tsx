import { useQuery } from '@tanstack/react-query'
import { Ellipsis } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NavLink, Outlet } from 'react-router'
import { LanguageSwitch } from '@/components/LanguageSwitch'
import { LogoutButton } from '@/components/LogoutButton'
import { SyncStatus, SyncWarnings } from '@/components/SyncStatus'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'
import { allEntries, primaryEntries } from './navigation.ts'

/**
 * The one responsive layout: a fixed left sidebar on desktop, a slim top bar
 * and a bottom tab bar on a phone.
 */
export function Shell() {
  const { t } = useTranslation()
  const me = useQuery(api.session.me.queryOptions())

  // Nothing of the application shows before the session is known; without
  // one the browser is already on its way to the login.
  if (!me.data) {
    return (
      <p className="p-8 text-sm text-muted-foreground" role="status">
        {me.isError && !me.isFetching ? t('app.loadFailed') : t('app.loading')}
      </p>
    )
  }

  return (
    <div className="min-h-screen bg-muted/40">
      <aside className="fixed inset-y-0 hidden w-60 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex">
        <div className="px-5 py-5 text-sm font-bold tracking-tight">{t('app.name')}</div>
        <nav aria-label={t('nav.label')} className="flex-1 space-y-1 overflow-y-auto px-3">
          {allEntries.map((entry) => (
            <NavLink
              key={entry.path}
              to={entry.path}
              end={entry.path === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium',
                  isActive
                    ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                    : 'text-muted-foreground hover:bg-sidebar-accent/60',
                )
              }
            >
              <entry.icon size={16} /> {t(`nav.${entry.label}`)}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-3 border-t border-sidebar-border p-4">
          <SyncStatus />
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1 text-xs">
              <div className="truncate font-medium">{me.data.displayName}</div>
              {me.data.email && (
                <div className="truncate text-muted-foreground">{me.data.email}</div>
              )}
            </div>
            <LogoutButton />
          </div>
          <LanguageSwitch />
        </div>
      </aside>

      <header className="sticky top-0 z-10 flex items-center justify-between border-b bg-background px-4 py-3 md:hidden">
        <span className="text-sm font-bold">{t('app.name')}</span>
        <LanguageSwitch />
      </header>

      <main className="px-4 pb-24 pt-5 md:ml-60 md:px-8 md:pb-8 md:pt-8">
        <div className="mx-auto max-w-6xl">
          <SyncWarnings />
          <Outlet />
        </div>
      </main>

      <nav
        aria-label={t('nav.label')}
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t bg-background md:hidden"
      >
        {[...primaryEntries, { path: '/more', label: 'more' as const, icon: Ellipsis }].map(
          (entry) => (
            <NavLink
              key={entry.path}
              to={entry.path}
              end={entry.path === '/'}
              className={({ isActive }) =>
                cn(
                  'flex min-w-0 flex-col items-center gap-0.5 px-1 py-2 text-[11px]',
                  isActive ? 'font-semibold text-foreground' : 'text-muted-foreground',
                )
              }
            >
              <entry.icon size={18} />
              <span className="max-w-full truncate">{t(`nav.${entry.label}`)}</span>
            </NavLink>
          ),
        )}
      </nav>
    </div>
  )
}
