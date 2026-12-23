import { useEffect } from 'react'
import { useLocation, useSearchParams } from 'react-router'
import { isDay } from '../../shared/days.ts'
import { type Page, pageSizes } from '../../shared/paging.ts'

/** Where each list was left, by its path, for the way back from what it leads to. */
const left = new Map<string, string>()

/** The address of a page that may be a list: with the page, search and filters it was left with. */
export const addressLeft = (path: string) => `${path}${left.get(path) ?? ''}`

/** What a list needs to know of the query that reads its page. */
type PageQuery = { data: Page<unknown> | undefined; isPlaceholderData: boolean }

/**
 * Page, page size, search and filters of a long list, kept in the address so
 * that they survive a reload and the way back (spec section 14.4). Any change
 * but one of the page leads to the first page.
 */
export function useListAddress() {
  const [params, setParams] = useSearchParams()
  const { pathname, search } = useLocation()
  useEffect(() => {
    left.set(pathname, search)
  }, [pathname, search])

  const asked = Number(params.get('page'))
  const page = Number.isSafeInteger(asked) && asked >= 1 && asked <= 1_000_000 ? asked : 1
  const size = pageSizes.find((each) => String(each) === params.get('size')) ?? pageSizes[0]
  /** Sets parameters, or takes those out that are empty. */
  const set = (changes: Record<string, string>, options?: { replace?: boolean }) =>
    setParams((current) => {
      const next = new URLSearchParams(current)
      for (const [name, value] of Object.entries({ page: '', ...changes })) {
        if (value) next.set(name, value)
        else next.delete(name)
      }
      return next
    }, options)
  return {
    page,
    size,
    get: (name: string) => params.get(name) ?? '',
    /** The search text, no longer than the server takes it. */
    search: (params.get('search') ?? '').slice(0, 200),
    /** A parameter that is a day; what is none, in an address typed by hand, counts as not given. */
    day: (name: string) => {
      const day = params.get(name) ?? ''
      return isDay(day) ? day : ''
    },
    set,
    /** Drops search and filters. */
    reset: () => setParams(size === pageSizes[0] ? {} : { size: String(size) }),
    /** What the table shows of the pages. */
    pagesOf: ({ data, isPlaceholderData }: PageQuery) => ({
      // The server answers a page beyond the end with the last one.
      page: data && !isPlaceholderData ? data.page : page,
      size,
      total: data?.total ?? 0,
      onPage: (next: number) => set({ page: next === 1 ? '' : String(next) }),
      onSize: (next: number) => set({ size: next === pageSizes[0] ? '' : String(next) }),
    }),
  }
}
