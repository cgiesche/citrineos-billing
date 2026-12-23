/** How many rows of a long list a page holds; the first is the default (spec section 14.4). */
export const pageSizes = [25, 50, 100] as const

export type PageSize = (typeof pageSizes)[number]

/** One page of a long list, with how many rows there are on all of its pages. */
export type Page<T> = { rows: T[]; total: number; page: number; size: PageSize }
