import {
  FileText,
  KeyRound,
  LayoutDashboard,
  type LucideIcon,
  Play,
  PlugZap,
  Settings,
  Tags,
  Users,
  Zap,
} from 'lucide-react'
import type { Messages } from '../../shared/i18n/index.ts'

export type NavEntry = {
  path: string
  label: Exclude<keyof Messages['nav'], 'label' | 'more'>
  icon: LucideIcon
}

/** The four prototyped entries: the sidebar's first four and the phone's tab bar. */
export const primaryEntries: NavEntry[] = [
  { path: '/', label: 'overview', icon: LayoutDashboard },
  { path: '/customers', label: 'customers', icon: Users },
  { path: '/invoicing-run', label: 'invoicingRun', icon: Play },
  { path: '/documents', label: 'documents', icon: FileText },
]

/** The entries below them in the sidebar; on a phone they sit behind "More". */
export const secondaryEntries: NavEntry[] = [
  { path: '/transactions', label: 'transactions', icon: Zap },
  { path: '/authorizations', label: 'authorizations', icon: KeyRound },
  { path: '/stations', label: 'stations', icon: PlugZap },
  { path: '/tariffs', label: 'tariffs', icon: Tags },
  { path: '/settings', label: 'settings', icon: Settings },
]

export const allEntries = [...primaryEntries, ...secondaryEntries]
