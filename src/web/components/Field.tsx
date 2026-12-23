import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

/** A labelled form control; `children` receives the id the label points to. */
export function Field({
  label,
  optional,
  hint,
  className,
  children,
}: {
  label: string
  /** Says so behind the label. */
  optional?: boolean
  hint?: string
  className?: string
  children: (id: string) => React.ReactNode
}) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
        {optional && ` (${t('common.optional')})`}
      </label>
      {children(id)}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}
