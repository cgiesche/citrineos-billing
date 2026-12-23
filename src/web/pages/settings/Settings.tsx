import { useTranslation } from 'react-i18next'
import { NavLink, Outlet } from 'react-router'
import { PageHeader } from '@/components/PageHeader'
import { PurgeListCard, RetentionHorizonCard, UserListCard } from '@/components/Retention'
import { cn } from '@/lib/utils'
import type { Messages } from '../../../shared/i18n/index.ts'
import { Company } from './Company.tsx'
import { Email } from './Email.tsx'
import { NumberRanges } from './NumberRanges.tsx'
import { Tax } from './Tax.tsx'

type SettingsPage = {
  path: string
  label: Exclude<keyof Messages['settings']['pages'], 'label'>
  element: React.ReactNode
}

/** The sub-pages of the settings, one topic each. */
export const settingsPages: SettingsPage[] = [
  { path: '/settings/company', label: 'company', element: <Company /> },
  { path: '/settings/tax', label: 'tax', element: <Tax /> },
  { path: '/settings/number-ranges', label: 'numberRanges', element: <NumberRanges /> },
  { path: '/settings/email', label: 'email', element: <Email /> },
  {
    path: '/settings/retention',
    label: 'retention',
    element: (
      <>
        <RetentionHorizonCard />
        <PurgeListCard />
      </>
    ),
  },
  { path: '/settings/users', label: 'users', element: <UserListCard /> },
]

/** The settings: a menu of the topics, and beside it the chosen one. */
export function Settings() {
  const { t } = useTranslation()
  return (
    <>
      <PageHeader title={t('nav.settings')} />
      <div className="gap-8 lg:grid lg:grid-cols-[12rem_minmax(0,1fr)]">
        <nav
          aria-label={t('settings.pages.label')}
          className="mb-6 flex flex-wrap gap-1 self-start lg:sticky lg:top-8 lg:flex-col"
        >
          {settingsPages.map((page) => (
            <NavLink
              key={page.path}
              to={page.path}
              className={({ isActive }) =>
                cn(
                  'rounded-md border-l-4 px-3 py-2 text-sm font-medium',
                  isActive
                    ? 'border-l-primary bg-background text-primary shadow-sm'
                    : 'border-l-transparent hover:bg-background',
                )
              }
            >
              {t(`settings.pages.${page.label}`)}
            </NavLink>
          ))}
        </nav>
        <div className="min-w-0">
          <Outlet />
        </div>
      </div>
    </>
  )
}
