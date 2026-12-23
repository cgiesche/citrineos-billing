import { cn } from '@/lib/utils'

const tones = {
  neutral: 'border-input bg-background text-foreground',
  warning: 'border-amber-600/60 bg-amber-50 text-amber-950',
  /** The two types of documents, told apart at a glance. */
  invoice: 'border-sky-600/50 bg-sky-50 text-sky-950',
  chargingReceipt: 'border-violet-600/50 bg-violet-50 text-violet-950',
}

/** A short mark on an item; its text says what the colour means. */
export function Badge({
  tone = 'neutral',
  className,
  children,
}: {
  tone?: keyof typeof tones
  className?: string
  children: React.ReactNode
}) {
  return (
    <span
      className={cn(
        'inline-block rounded-md border px-1.5 py-0.5 text-xs font-medium',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  )
}
