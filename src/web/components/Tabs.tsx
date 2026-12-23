import { NavLink } from 'react-router'
import { cn } from '@/lib/utils'

/** The parts of a page, each with an address of its own. */
export function Tabs({ label, tabs }: { label: string; tabs: { to: string; label: string }[] }) {
  return (
    <nav aria-label={label} className="mb-6 flex gap-1 overflow-x-auto border-b border-input">
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end
          className={({ isActive }) =>
            cn(
              '-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium',
              isActive
                ? 'border-b-primary text-primary'
                : 'border-b-transparent hover:border-b-input',
            )
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  )
}
