import { cn } from '@/lib/utils'

/** A titled block of a page. */
export function Card({
  title,
  intro,
  action,
  className,
  children,
}: {
  title?: string
  intro?: string
  /** The buttons in the head of the block. */
  action?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <section className={cn('mb-6 rounded-lg border bg-background', className)}>
      {(title || intro) && (
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-b px-5 py-3">
          <div className={cn('min-w-0 flex-1', intro ? 'basis-72' : 'basis-40')}>
            {title && <h2 className="text-base font-semibold tracking-tight">{title}</h2>}
            {intro && <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{intro}</p>}
          </div>
          {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
        </div>
      )}
      <div className="p-5">{children}</div>
    </section>
  )
}

/** A message in a block: what went wrong, what is missing, or what was done. */
export function Notice({
  tone,
  children,
}: {
  tone: 'error' | 'warning' | 'success'
  children: React.ReactNode
}) {
  return (
    <div
      role={tone === 'success' ? 'status' : 'alert'}
      className={cn(
        'rounded-md border px-3 py-2 text-sm',
        tone === 'error' && 'border-red-600/50 bg-red-50 text-red-950',
        tone === 'warning' && 'border-amber-600/60 bg-amber-50 text-amber-950',
        tone === 'success' && 'border-emerald-600/50 bg-emerald-50 text-emerald-950',
      )}
    >
      {children}
    </div>
  )
}
