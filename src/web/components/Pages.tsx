import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/input'
import { pageSizes } from '../../shared/paging.ts'

export type PagesProps = {
  page: number
  size: number
  /** The rows of all pages. */
  total: number
  onPage: (page: number) => void
  onSize: (size: number) => void
}

/** The pages of a long list, below its rows; nothing while they fit on the smallest page. */
export function Pages({ of, page, size, total, onPage, onSize }: PagesProps & { of: string }) {
  const { t, i18n } = useTranslation()
  const sizeId = useId()
  if (total <= pageSizes[0]) return null
  const last = Math.max(1, Math.ceil(total / size))
  const number = (value: number) => value.toLocaleString(i18n.resolvedLanguage)
  return (
    <nav
      aria-label={t('table.pagesOf', { title: of })}
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t px-4 py-3 text-sm"
    >
      <div className="flex items-center gap-2 text-muted-foreground">
        <label htmlFor={sizeId}>{t('table.size')}</label>
        <Select
          id={sizeId}
          className="h-8 w-auto text-foreground"
          value={size}
          onChange={(event) => onSize(Number(event.target.value))}
        >
          {pageSizes.map((each) => (
            <option key={each} value={each}>
              {each}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex items-center gap-3">
        <span role="status" className="tabular-nums text-muted-foreground">
          {t('table.shown', {
            from: number((page - 1) * size + 1),
            to: number(Math.min(page * size, total)),
            total: number(total),
          })}
        </span>
        <Button
          variant="outline"
          size="sm"
          aria-label={t('table.previous')}
          disabled={page <= 1}
          onClick={() => onPage(Math.min(page, last) - 1)}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="outline"
          size="sm"
          aria-label={t('table.next')}
          disabled={page >= last}
          onClick={() => onPage(page + 1)}
        >
          <ChevronRight />
        </Button>
      </div>
    </nav>
  )
}
