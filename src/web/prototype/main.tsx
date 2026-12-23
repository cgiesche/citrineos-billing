/**
 * PROTOTYPE, throwaway. Three variants of the Customer page, the Assignment page and Settings,
 * switchable via `?variant=`, on the paths the real app uses (behind a `#`, so no server is needed).
 */
import './prototype.css'
import { Ellipsis } from 'lucide-react'
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  HashRouter,
  Link,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
} from 'react-router'
import { cn } from '@/lib/utils'
import { de } from '../../shared/i18n/de.ts'
import { allEntries, primaryEntries } from '../layout/navigation.ts'
import { AssignmentPage } from './assignment.tsx'
import { CustomerEdit, CustomerNew, CustomerPage, CustomersPage } from './customers.tsx'
import { SettingsPage } from './settings.tsx'
import { Switcher } from './switcher.tsx'
import { TransactionsPage } from './transactions.tsx'
import { PageHeader, Proto, type TableState, Toast, useProto, type Variant } from './ui.tsx'

const built = ['/customers', '/transactions', '/settings']

function Shell() {
  const { variant } = useProto()
  const { pathname } = useLocation()
  useEffect(() => {
    if (pathname) window.scrollTo(0, 0)
  }, [pathname])
  const rail = variant === 'C'
  const dark = variant !== 'A'
  return (
    <div className="min-h-screen bg-page">
      <aside
        className={cn(
          'fixed inset-y-0 z-20 hidden flex-col md:flex',
          rail ? 'w-24' : 'w-60',
          dark ? 'bg-dark text-white' : 'border-r border-slate-400/80 bg-background',
        )}
      >
        <div className={cn('py-5 text-sm font-bold', rail ? 'px-2 text-center text-xs' : 'px-6')}>
          CitrineOS Billing
        </div>
        <nav
          aria-label="Hauptnavigation"
          className={cn('flex-1 space-y-1 overflow-y-auto', rail ? 'px-1.5' : 'px-3')}
        >
          {allEntries.map((entry) => (
            <NavLink
              key={entry.path}
              to={entry.path}
              end={entry.path === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center rounded-md font-medium',
                  rail ? 'flex-col gap-1 px-0.5 py-2 text-[11px]' : 'gap-2.5 px-3 py-2 text-sm',
                  dark
                    ? isActive
                      ? 'bg-dark-active text-white'
                      : 'text-slate-200 hover:bg-white/10'
                    : isActive
                      ? 'bg-soft text-soft-foreground'
                      : 'text-foreground hover:bg-accent',
                )
              }
            >
              <entry.icon size={rail ? 20 : 17} /> {de.nav[entry.label]}
            </NavLink>
          ))}
        </nav>
        <div
          className={cn(
            'border-t p-4 text-xs',
            dark ? 'border-white/20 text-slate-200' : 'text-muted-foreground',
            rail && 'p-2 text-center',
          )}
        >
          {rail ? (
            'Sync 14:05'
          ) : (
            <>
              Letzte Synchronisierung 14:05
              <br />
              Max Beispiel
            </>
          )}
        </div>
      </aside>
      <header
        className={cn(
          'sticky top-0 z-10 px-4 py-3 text-sm font-bold md:hidden',
          dark ? 'bg-dark text-white' : 'border-b bg-background',
        )}
      >
        CitrineOS Billing
      </header>
      <main
        className={cn('px-4 pb-32 pt-6 md:px-8 md:pb-24 md:pt-8', rail ? 'md:ml-24' : 'md:ml-60')}
      >
        <div className={cn('mx-auto', rail ? 'max-w-[1500px]' : 'max-w-6xl')}>
          <Outlet />
        </div>
      </main>
      <nav
        aria-label="Hauptnavigation"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-slate-400 bg-background md:hidden"
      >
        {[
          ...primaryEntries.map((e) => ({ ...e, text: de.nav[e.label] })),
          { path: '/settings', icon: Ellipsis, text: 'Mehr' },
        ].map((entry) => (
          <NavLink
            key={entry.path}
            to={entry.path}
            end={entry.path === '/'}
            className={({ isActive }) =>
              cn(
                'flex min-w-0 flex-col items-center gap-0.5 py-2 text-[11px]',
                isActive ? 'font-semibold text-primary' : 'text-muted-foreground',
              )
            }
          >
            <entry.icon size={18} /> <span className="max-w-full truncate">{entry.text}</span>
          </NavLink>
        ))}
      </nav>
      <Toast />
    </div>
  )
}

function NotBuilt() {
  const { pathname } = useLocation()
  const entry = allEntries.find((each) => each.path === pathname)
  return (
    <>
      <PageHeader title={entry ? de.nav[entry.label] : 'Nicht gefunden'} />
      <p className="text-sm">
        Diese Seite gehört nicht zum Prototyp. Gebaut sind{' '}
        {built.map((path, i) => (
          <span key={path}>
            {i > 0 && ', '}
            <Link className="font-medium text-primary underline" to={path}>
              {de.nav[allEntries.find((each) => each.path === path)?.label ?? 'customers']}
            </Link>
          </span>
        ))}
        .
      </p>
    </>
  )
}

// Variant, palette and table state sit before the `#`, so they survive navigation and a reload.
const read = () => {
  const params = new URLSearchParams(window.location.search)
  const variant = params.get('variant') ?? ''
  const palette = params.get('palette') ?? ''
  const table = params.get('table') ?? ''
  return {
    variant: (['A', 'B', 'C', 'D'].includes(variant) ? variant : 'D') as Variant,
    palette: ['petrol', 'blue', 'graphite'].includes(palette) ? palette : 'petrol',
    table: (['loading', 'failed'].includes(table) ? table : 'normal') as TableState,
  }
}

function Prototype() {
  const [choice, setChoice] = useState(read)
  useEffect(() => {
    document.documentElement.dataset.palette = choice.palette
  }, [choice.palette])
  const onChange = (key: string, value: string) => {
    const url = new URL(window.location.href)
    url.searchParams.set(key, value)
    window.history.replaceState(window.history.state, '', url)
    setChoice(read())
  }
  return (
    <Proto value={{ variant: choice.variant, tableState: choice.table }}>
      <HashRouter>
        <Routes>
          <Route element={<Shell />}>
            <Route path="/" element={<Navigate to="/customers/10001" replace />} />
            <Route path="/customers" element={<CustomersPage />} />
            <Route path="/customers/new" element={<CustomerNew />} />
            <Route path="/customers/:id" element={<CustomerPage />} />
            <Route path="/customers/:id/edit" element={<CustomerEdit />} />
            <Route path="/customers/:id/assignments/:assignmentId" element={<AssignmentPage />} />
            <Route path="/transactions" element={<TransactionsPage />} />
            <Route path="/settings/:page?" element={<SettingsPage />} />
            <Route path="*" element={<NotBuilt />} />
          </Route>
        </Routes>
      </HashRouter>
      <Switcher
        variant={choice.variant}
        palette={choice.palette}
        tableState={choice.table}
        onChange={onChange}
      />
    </Proto>
  )
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Prototype />
  </StrictMode>,
)
