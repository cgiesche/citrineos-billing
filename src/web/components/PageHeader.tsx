import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router'
import { addressLeft } from '@/lib/list-address'

/**
 * The head of a page: the way back where the page belongs to a list, the
 * title, what identifies its object, and the acts on the page as a whole.
 */
export function PageHeader({
  title,
  back,
  details,
  children,
}: {
  title: React.ReactNode
  back?: { to: string; label: string }
  details?: React.ReactNode
  /** The buttons beside the title. */
  children?: React.ReactNode
}) {
  return (
    <header className="mb-6">
      {back && (
        <Link
          to={addressLeft(back.to)}
          className="mb-1 inline-flex items-center gap-1 text-sm font-medium hover:underline"
        >
          <ChevronLeft size={16} aria-hidden /> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {details && <div className="mt-1 text-sm text-muted-foreground">{details}</div>}
        </div>
        {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
      </div>
    </header>
  )
}
