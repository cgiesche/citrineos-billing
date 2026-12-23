import { keepPreviousData } from '@tanstack/react-query'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { type ListQuery, NotLoaded } from '@/components/NotLoaded'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

/** For the query of a picker: it keeps its entries while the next search is under way. */
export const whilePicking = { placeholderData: keepPreviousData }

/**
 * Chooses one of many: a search, which the server answers, over a short list
 * of what it found. What is chosen stays in view, whatever is searched next.
 */
export function SearchPicker<T extends { id: string }>({
  label,
  searchLabel,
  search,
  onSearch,
  query,
  value,
  onChange,
  empty,
  entry,
  className,
  children,
}: {
  label: string
  searchLabel: string
  search: string
  onSearch: (search: string) => void
  query: Omit<ListQuery, 'data'> & { data: { rows: T[]; total: number } | undefined }
  value: T | undefined
  onChange: (chosen: T) => void
  empty: string
  /** What an entry shows. */
  entry: (each: T) => React.ReactNode
  className?: string
  /** What else narrows or widens the search. */
  children?: React.ReactNode
}) {
  const { t } = useTranslation()
  const searchId = useId()
  const name = useId()
  const { rows, total } = query.data ?? { rows: [], total: 0 }
  const shown = value ? [value, ...rows.filter(({ id }) => id !== value.id)] : rows
  const more = total - rows.length
  return (
    <fieldset className={cn('min-w-0 space-y-2', className)}>
      <legend className="mb-1.5 text-sm font-medium">{label}</legend>
      <label htmlFor={searchId} className="sr-only">
        {searchLabel}
      </label>
      <Input
        id={searchId}
        type="search"
        autoComplete="off"
        maxLength={200}
        placeholder={searchLabel}
        value={search}
        onChange={(event) => onSearch(event.target.value)}
        // Enter searches here, it does not submit the form.
        onKeyDown={(event) => event.key === 'Enter' && event.preventDefault()}
      />
      <div className="max-h-52 divide-y overflow-y-auto rounded-md border border-input">
        {!query.data ? (
          <NotLoaded query={query} />
        ) : shown.length === 0 ? (
          <p className="px-3 py-4 text-sm text-muted-foreground">{empty}</p>
        ) : (
          shown.map((each) => (
            <label
              key={each.id}
              className={cn(
                'flex cursor-pointer flex-wrap items-center gap-x-3 px-3 py-2 text-sm hover:bg-accent',
                value?.id === each.id && 'bg-accent',
              )}
            >
              <input
                type="radio"
                name={name}
                required
                checked={value?.id === each.id}
                onChange={() => onChange(each)}
              />
              {entry(each)}
            </label>
          ))
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span role="status">{more > 0 && t('common.moreFound', { count: more })}</span>
        {children}
      </div>
    </fieldset>
  )
}
