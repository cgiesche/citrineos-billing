// PROTOTYPE: shared parts of all variants.
import { ChevronLeft, ChevronRight, Ellipsis, Search, TriangleAlert, X } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { createContext, useContext, useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Input, Select } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { fmt, lastMessage, useVersion } from './data.ts'

/** D is the choice: B with the Settings of A. */
export type Variant = 'A' | 'B' | 'C' | 'D'
export type TableState = 'normal' | 'loading' | 'failed'
export const Proto = createContext<{ variant: Variant; tableState: TableState }>({
  variant: 'A',
  tableState: 'normal',
})
export const useProto = () => useContext(Proto)

export function PageHeader({
  back,
  title,
  sub,
  children,
}: {
  back?: [string, string]
  title: string
  sub?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <header className="mb-6">
      {back && (
        <Link
          to={back[0]}
          className="mb-2 inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
        >
          <ChevronLeft size={16} /> {back[1]}
        </Link>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {sub && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              {sub}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">{children}</div>
      </div>
    </header>
  )
}

/** A titled block that is not a table. */
export function Section({
  title,
  intro,
  action,
  editing,
  className,
  children,
}: {
  title?: string
  intro?: string
  action?: React.ReactNode
  editing?: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <section
      className={cn(
        'mb-8 rounded-lg border bg-background',
        editing && 'border-primary ring-2 ring-primary/25',
        className,
      )}
    >
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-3">
          <h2 className="text-base font-semibold">
            {title}
            {editing && (
              <span className="ml-2 text-sm font-normal text-primary">wird bearbeitet</span>
            )}
          </h2>
          {action}
        </div>
      )}
      <div className="p-5">
        {intro && <p className="mb-4 max-w-3xl text-sm text-muted-foreground">{intro}</p>}
        {children}
      </div>
    </section>
  )
}

/** Key and value pairs: how a single record is read. */
export function Facts({
  items,
  columns = 2,
}: {
  items: [string, React.ReactNode][]
  columns?: 1 | 2 | 3
}) {
  return (
    <dl
      className={cn(
        'grid gap-x-8 gap-y-4',
        columns > 1 && 'sm:grid-cols-2',
        columns === 3 && 'lg:grid-cols-3',
      )}
    >
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 break-words text-sm">{value || '–'}</dd>
        </div>
      ))}
    </dl>
  )
}

const tones = {
  neutral: 'border-slate-400 bg-slate-100 text-slate-800',
  info: 'border-primary/40 bg-soft text-soft-foreground',
  good: 'border-emerald-600/50 bg-emerald-50 text-emerald-900',
  warn: 'border-amber-600/60 bg-amber-50 text-amber-950',
  bad: 'border-red-600/50 bg-red-50 text-red-900',
}
export function Badge({
  tone = 'neutral',
  children,
}: {
  tone?: keyof typeof tones
  children: React.ReactNode
}) {
  return (
    <span
      className={cn(
        'inline-block whitespace-nowrap rounded border px-1.5 py-0.5 text-xs font-medium',
        tones[tone],
      )}
    >
      {children}
    </span>
  )
}
export function Hint({ children }: { children: React.ReactNode }) {
  return (
    <div className="mb-4 flex gap-2 rounded-md border border-amber-600/60 bg-amber-50 px-3 py-2 text-sm text-amber-950">
      <TriangleAlert size={16} className="mt-0.5 shrink-0" />
      <div>{children}</div>
    </div>
  )
}

export type MenuItem = { label: string; onSelect: () => void; danger?: boolean; disabled?: string }
export function RowMenu({
  label,
  items,
  bordered,
}: {
  label: string
  items: MenuItem[]
  bordered?: boolean
}) {
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger asChild>
        <Button
          variant={bordered ? 'outline' : 'ghost'}
          size="icon"
          className={cn('data-[state=open]:bg-accent', !bordered && 'size-8')}
          aria-label={label}
        >
          <Ellipsis />
        </Button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-50 min-w-52 max-w-72 rounded-md border bg-popover p-1 text-sm shadow-lg"
        >
          {items.map((item) => (
            <DropdownMenu.Item
              key={item.label}
              disabled={!!item.disabled}
              onSelect={item.onSelect}
              className={cn(
                'cursor-pointer rounded px-3 py-2 outline-none data-[highlighted]:bg-accent',
                item.danger && 'text-destructive',
                item.disabled && 'cursor-default text-muted-foreground',
              )}
            >
              {item.label}
              {item.disabled && <span className="block text-xs">{item.disabled}</span>}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}

/** A dialog that holds one form with one Save and one Cancel. */
export function FormDialog({
  title,
  submit,
  danger,
  onClose,
  onSubmit,
  children,
}: {
  title: string
  submit: string
  danger?: boolean
  onClose: () => void
  onSubmit: (data: FormData) => void
  children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    if (ref.current && !ref.current.open) ref.current.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onClose={onClose}
      className="m-auto w-[calc(100%-2rem)] max-w-xl rounded-lg border bg-background text-foreground shadow-2xl backdrop:bg-black/50"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onSubmit(new FormData(event.currentTarget))
          onClose()
        }}
      >
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h2 id={id} className="font-semibold">
            {title}
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="Schließen"
            onClick={onClose}
          >
            <X />
          </Button>
        </div>
        <div className="space-y-4 p-5 text-sm">{children}</div>
        <div className="flex justify-end gap-2 border-t bg-muted px-5 py-3">
          <Button type="button" variant="outline" onClick={onClose}>
            Abbrechen
          </Button>
          <Button type="submit" variant={danger ? 'destructive' : 'default'}>
            {submit}
          </Button>
        </div>
      </form>
    </dialog>
  )
}

export type Column<T> = { label: string; right?: boolean; cell: (row: T) => React.ReactNode }

/** The state of a list lives in the URL: `<name>.page`, `<name>.size` and its filters. */
export function useListParams(name: string) {
  const [params, setParams] = useSearchParams()
  const get = (key: string, fallback = '') => params.get(`${name}.${key}`) ?? fallback
  const set = (values: Record<string, string>) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        // Every change of a filter returns to the first page.
        if (!('page' in values)) next.delete(`${name}.page`)
        for (const [key, value] of Object.entries(values)) {
          if (value) next.set(`${name}.${key}`, value)
          else next.delete(`${name}.${key}`)
        }
        return next
      },
      { replace: true },
    )
  const reset = () =>
    setParams(
      (current) => new URLSearchParams([...current].filter(([key]) => !key.startsWith(`${name}.`))),
      { replace: true },
    )
  return { get, set, reset }
}

export function SearchBox({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  className?: string
}) {
  return (
    <div className={cn('relative w-full sm:w-72', className)}>
      <Search
        size={16}
        className="pointer-events-none absolute left-2.5 top-2.5 text-muted-foreground"
      />
      <Input
        type="search"
        className="pl-8"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}
export function Filter({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: [string, string][]
}) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <Select
        aria-label={label}
        className="w-auto"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </Select>
    </div>
  )
}

/** The one table: its own frame with title, count, filters, action, rows and pages. */
export function Table<T>({
  name,
  title,
  action,
  filters,
  filtered,
  columns,
  rows,
  rowKey,
  href,
  muted,
  menu,
  empty,
  paged = true,
  size = 25,
  note,
}: {
  name: string
  title: string
  action?: React.ReactNode
  filters?: React.ReactNode
  filtered?: boolean
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string | number
  href?: (row: T) => string
  muted?: (row: T) => boolean
  menu?: (row: T) => { label: string; items: MenuItem[] }
  empty: React.ReactNode
  paged?: boolean
  size?: number
  note?: React.ReactNode
}) {
  const list = useListParams(name)
  const navigate = useNavigate()
  const { tableState } = useProto()
  const pageSize = paged ? Number(list.get('size', String(size))) : rows.length || 1
  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const page = Math.min(pages, Math.max(1, Number(list.get('page', '1')) || 1))
  const shown = rows.slice((page - 1) * pageSize, page * pageSize)
  const blocked = tableState !== 'normal'
  const span = columns.length + (menu ? 1 : 0)
  return (
    <section
      className="mb-8 overflow-hidden rounded-lg border border-slate-400/80 bg-background shadow-sm"
      aria-label={title}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <h2 className="text-base font-semibold">
          {title}{' '}
          {!blocked && (
            <span className="ml-1 font-normal tabular-nums text-muted-foreground">
              {fmt.count(rows.length)}
            </span>
          )}
        </h2>
        {action}
      </div>
      {filters && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-4 py-2.5">
          {filters}
        </div>
      )}
      {note && (
        <div className="border-t bg-soft px-4 py-2 text-sm text-soft-foreground">{note}</div>
      )}
      <table className="w-full text-sm">
        <thead className="hidden border-y border-slate-400/80 bg-head md:table-header-group">
          <tr>
            {columns.map((column) => (
              <th
                key={column.label}
                scope="col"
                className={cn(
                  'px-4 py-2 text-left text-xs font-semibold',
                  column.right && 'text-right',
                )}
              >
                {column.label}
              </th>
            ))}
            {menu && (
              <th className="w-12">
                <span className="sr-only">Aktionen</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody className="border-t md:border-t-0">
          {tableState === 'loading' &&
            [1, 2, 3, 4, 5].map((each) => (
              <tr key={each} className="border-b">
                <td colSpan={span} className="px-4 py-3">
                  <div className="h-4 animate-pulse rounded bg-head" />
                </td>
              </tr>
            ))}
          {tableState === 'failed' && (
            <tr>
              <td colSpan={span} className="px-4 py-10 text-center">
                <p className="font-medium text-destructive">
                  Die Liste konnte nicht geladen werden.
                </p>
                <Button variant="outline" size="sm" className="mt-3">
                  Erneut versuchen
                </Button>
              </td>
            </tr>
          )}
          {!blocked && rows.length === 0 && (
            <tr>
              <td colSpan={span} className="px-4 py-10 text-center text-muted-foreground">
                {filtered ? (
                  <>
                    <p>Kein Eintrag passt zu Suche und Filtern.</p>
                    <Button variant="outline" size="sm" className="mt-3" onClick={list.reset}>
                      Filter zurücksetzen
                    </Button>
                  </>
                ) : (
                  empty
                )}
              </td>
            </tr>
          )}
          {!blocked &&
            shown.map((row) => (
              <tr
                key={rowKey(row)}
                className={cn(
                  'relative block border-b py-2 last:border-b-0 md:table-row md:py-0',
                  href && 'cursor-pointer hover:bg-soft/60',
                  muted?.(row) && 'bg-slate-50 text-muted-foreground',
                )}
                onClick={(event) => {
                  if (href && !(event.target as HTMLElement).closest('a,button,input,[role=menu]'))
                    navigate(href(row))
                }}
              >
                {columns.map((column, index) => (
                  <td
                    key={column.label}
                    data-label={column.label}
                    className={cn(
                      'flex justify-between gap-4 px-4 py-1 before:text-xs before:text-muted-foreground before:content-[attr(data-label)] md:table-cell md:py-2.5 md:align-top md:before:content-none',
                      column.right && 'tabular-nums md:text-right',
                      index === 0 && menu && 'pr-14 md:pr-4',
                    )}
                  >
                    <div className={cn('min-w-0 text-right', !column.right && 'md:text-left')}>
                      {index === 0 && href ? (
                        <Link to={href(row)} className="font-medium text-primary hover:underline">
                          {column.cell(row)}
                        </Link>
                      ) : (
                        column.cell(row)
                      )}
                    </div>
                  </td>
                ))}
                {menu && (
                  <td className="absolute right-2 top-1 md:static md:py-1 md:pr-2 md:text-right">
                    <RowMenu {...menu(row)} />
                  </td>
                )}
              </tr>
            ))}
        </tbody>
      </table>
      {paged && !blocked && rows.length > Math.min(10, size) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-400/80 bg-muted px-4 py-2 text-sm">
          <span className="tabular-nums">
            {fmt.count((page - 1) * pageSize + 1)}–
            {fmt.count(Math.min(rows.length, page * pageSize))} von {fmt.count(rows.length)}
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <Filter
              label="Zeilen"
              value={String(pageSize)}
              onChange={(value) => list.set({ size: value })}
              options={[...new Set([size, 25, 50, 100])]
                .sort((a, b) => a - b)
                .map((n) => [String(n), String(n)])}
            />
            <span className="tabular-nums">
              Seite {fmt.count(page)} von {fmt.count(pages)}
            </span>
            <div className="flex gap-1">
              <Button
                variant="outline"
                size="icon"
                className="size-8"
                aria-label="Vorherige Seite"
                disabled={page <= 1}
                onClick={() => list.set({ page: String(page - 1) })}
              >
                <ChevronLeft />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="size-8"
                aria-label="Nächste Seite"
                disabled={page >= pages}
                onClick={() => list.set({ page: String(page + 1) })}
              >
                <ChevronRight />
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

/** Says what the last action changed. */
export function Toast() {
  const version = useVersion()
  const [closed, setClosed] = useState(0)
  useEffect(() => {
    const timer = setTimeout(() => setClosed(version), 6000)
    return () => clearTimeout(timer)
  }, [version])
  if (version === closed) return null
  return (
    <div
      role="status"
      className="fixed right-4 top-4 z-50 max-w-sm rounded-md border border-emerald-700 bg-emerald-50 px-4 py-3 text-sm text-emerald-950 shadow-lg"
    >
      {lastMessage()}
    </div>
  )
}
