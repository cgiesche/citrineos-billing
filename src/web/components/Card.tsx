import { cn } from '@/lib/utils'

/** A titled block of a page. */
export function Card({
  title,
  intro,
  className,
  children,
}: {
  title?: string
  intro?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <section className={cn('mb-6 rounded-lg border bg-background p-5', className)}>
      {title && <h2 className="text-base font-semibold tracking-tight">{title}</h2>}
      {intro && <p className="mt-1 text-sm text-muted-foreground">{intro}</p>}
      <div className={cn((title || intro) && 'mt-4')}>{children}</div>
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
        tone === 'error' && 'border-destructive/40 bg-destructive/5 text-destructive',
        tone === 'warning' && 'border-amber-300 bg-amber-50 text-amber-900',
        tone === 'success' && 'border-emerald-300 bg-emerald-50 text-emerald-900',
      )}
    >
      {children}
    </div>
  )
}
