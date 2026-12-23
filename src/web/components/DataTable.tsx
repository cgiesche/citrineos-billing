import { ChevronRight } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { type ListQuery, NotLoaded } from '@/components/NotLoaded'
import { Pages, type PagesProps } from '@/components/Pages'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type Column = { label: string; align?: 'right' }

export type Row = {
  key: string
  cells: React.ReactNode[]
  muted?: boolean
  /** The acts on the row, behind one button; `of` names the row. */
  menu?: { of: string; items: RowMenuItem[] }
  /** What a button in the row unfolds below it; `of` names the row. */
  details?: { of: string; content: React.ReactNode }
}

export type DataTableProps = {
  title: string
  /** 3 for a table within a titled block. */
  level?: 2 | 3
  intro?: React.ReactNode
  /** The buttons in the head of the table. */
  action?: React.ReactNode
  filters?: React.ReactNode
  /** What the User has to know before reading the rows, such as warnings. */
  children?: React.ReactNode
  columns: Column[]
  rows: Row[]
  /** Shown instead of the rows when there are none. */
  empty: string
  /** While a search or a filter narrows the rows: what an empty table says, and the way out. */
  narrowed?: { empty: string; onReset: () => void } | false
  /** Where the rows come from, so that loading and failed do not look like empty. */
  query?: ListQuery
  /** Of a long list, of which `rows` is one page. */
  pages?: PagesProps
  /** Totals and notes below the rows. */
  footer?: React.ReactNode
}

/**
 * The one table of the UI. It stands in a frame of its own with its title,
 * the count, filters and acts, and never holds a form. On a narrow screen it
 * turns into stacked rows: each cell then shows its column's label in front
 * of its value.
 */
export function DataTable({
  title,
  level = 2,
  intro,
  action,
  filters,
  children,
  columns,
  rows,
  empty,
  narrowed,
  query,
  pages,
  footer,
}: DataTableProps) {
  const { t, i18n } = useTranslation()
  const Heading = level === 2 ? 'h2' : 'h3'
  const known = !query || query.data !== undefined
  const withMenu = rows.some((row) => row.menu)
  const withDetails = rows.some((row) => row.details)
  const frame = useRef<HTMLElement>(null)
  const page = pages?.page
  const shownPage = useRef(page)
  useEffect(() => {
    // The next page is read from its first row on, not from where the buttons are.
    if (page !== shownPage.current && (frame.current?.getBoundingClientRect().top ?? 0) < 0) {
      frame.current?.scrollIntoView()
    }
    shownPage.current = page
  }, [page])
  return (
    <section
      ref={frame}
      className="mb-6 overflow-hidden rounded-lg border border-input/70 bg-background shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-4 py-3">
        <div className="min-w-0 flex-1 basis-72">
          <div className="flex items-baseline gap-2">
            <Heading className="text-base font-semibold tracking-tight">{title}</Heading>
            {known && (
              <span className="text-sm tabular-nums text-muted-foreground">
                {(pages?.total ?? rows.length).toLocaleString(i18n.resolvedLanguage)}
              </span>
            )}
          </div>
          {intro && <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{intro}</p>}
        </div>
        {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
      </div>
      {filters && (
        <div className="flex flex-wrap items-end gap-x-5 gap-y-3 border-t px-4 py-3">{filters}</div>
      )}
      {children && <div className="space-y-3 border-t px-4 py-3 empty:hidden">{children}</div>}
      <div className="border-t border-input/70">
        {!known ? (
          <NotLoaded query={query} />
        ) : rows.length === 0 ? (
          <Empty text={empty} narrowed={narrowed} />
        ) : (
          <div className="relative md:overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="hidden bg-table-header md:table-header-group">
                <tr className="border-b border-input/70 text-left text-xs">
                  {withDetails && (
                    <th scope="col" className="w-10">
                      <span className="sr-only">{t('table.details')}</span>
                    </th>
                  )}
                  {columns.map((column) => (
                    <th
                      key={column.label}
                      scope="col"
                      className={cn(
                        'px-4 py-2 font-semibold',
                        column.align === 'right' && 'text-right',
                      )}
                    >
                      {column.label || <ActionsHeader />}
                    </th>
                  ))}
                  {withMenu && (
                    <th scope="col" className="sticky right-0 w-12 bg-table-header">
                      <ActionsHeader />
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <TableRow
                    key={row.key}
                    row={row}
                    columns={columns}
                    withMenu={withMenu}
                    withDetails={withDetails}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {pages && known && <Pages of={title} {...pages} />}
      {footer && <div className="space-y-2 border-t px-4 py-3 empty:hidden">{footer}</div>}
    </section>
  )
}

function ActionsHeader() {
  const { t } = useTranslation()
  return <span className="sr-only">{t('table.actions')}</span>
}

function TableRow({
  row,
  columns,
  withMenu,
  withDetails,
}: {
  row: Row
  columns: Column[]
  withMenu: boolean
  withDetails: boolean
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const detailsId = useId()
  const background = row.muted ? 'bg-muted text-muted-foreground' : 'bg-background'
  return (
    <>
      <tr
        className={cn(
          'relative block border-b py-2 last:border-b-0 md:table-row md:py-0 md:hover:bg-muted',
          open && 'border-b-0',
          background,
        )}
      >
        {withDetails && (
          <td className="absolute left-2 top-1 md:static md:py-1 md:pl-2">
            {row.details && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-8"
                aria-expanded={open}
                aria-controls={open ? detailsId : undefined}
                aria-label={`${t('table.details')}: ${row.details.of}`}
                onClick={() => setOpen(!open)}
              >
                <ChevronRight className={cn('transition-transform', open && 'rotate-90')} />
              </Button>
            )}
          </td>
        )}
        {row.cells.map((cell, index) => (
          <td
            key={columns[index]?.label}
            data-label={columns[index]?.label}
            className={cn(
              'flex justify-between gap-4 px-4 py-0.5 before:text-xs before:text-muted-foreground before:content-[attr(data-label)] md:table-cell md:py-2 md:before:content-none',
              columns[index]?.align === 'right' && 'tabular-nums md:text-right',
              // On a phone the menu and the button of the details stand in the corners of the row.
              index === 0 && row.menu && 'pr-14 md:pr-4',
              index === 0 && row.details && 'pl-12 md:pl-4',
            )}
          >
            <div className="min-w-0 text-right md:[text-align:inherit]">{cell}</div>
          </td>
        ))}
        {withMenu && (
          <td className="absolute right-2 top-1 md:sticky md:right-0 md:top-auto md:bg-inherit md:py-1 md:pr-2 md:text-right">
            {row.menu && <RowMenu {...row.menu} />}
          </td>
        )}
      </tr>
      {open && row.details && (
        <tr
          id={detailsId}
          className={cn('block border-b last:border-b-0 md:table-row', background)}
        >
          <td
            colSpan={columns.length + 1 + (withMenu ? 1 : 0)}
            className="block px-4 pb-4 pt-1 md:table-cell md:pl-14"
          >
            {row.details.content}
          </td>
        </tr>
      )}
    </>
  )
}

function Empty({ text, narrowed }: { text: string; narrowed: DataTableProps['narrowed'] }) {
  const { t } = useTranslation()
  return (
    <div className="space-y-3 px-4 py-8 text-center text-sm text-muted-foreground">
      <p>{narrowed ? narrowed.empty : text}</p>
      {narrowed && (
        <Button variant="outline" size="sm" onClick={narrowed.onReset}>
          {t('table.reset')}
        </Button>
      )}
    </div>
  )
}
