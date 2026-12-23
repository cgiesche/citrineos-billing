import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { type Page, type PageSize, pageSizes } from '../../shared/paging.ts'

/** Which page of a long list is asked for; the first of the default size unless said. */
export const paging = {
  page: z.number().int().min(1).max(1_000_000).default(1),
  size: z
    .union([z.literal(pageSizes[0]), z.literal(pageSizes[1]), z.literal(pageSizes[2])])
    .default(pageSizes[0]),
}

export type Paging = { page: number; size: PageSize }

/**
 * Reads one page of a list of `total` rows. A page beyond the end is answered
 * with the last one: the rows before it may have gone since it was left.
 */
export async function pageOf<T>(
  { page, size }: Paging,
  total: number,
  read: (span: { limit: number; offset: number }) => Promise<T[]>,
): Promise<Page<T>> {
  const shown = Math.min(page, Math.max(1, Math.ceil(total / size)))
  const rows = total === 0 ? [] : await read({ limit: size, offset: (shown - 1) * size })
  return { rows, total, page: shown, size }
}

/** A search text as a pattern that matches it anywhere, taken literally. */
export const containing = (text: string) =>
  `%${text.replace(/[\\%_]/g, (special) => `\\${special}`)}%`

export const searchText = z.string().trim().max(200).optional()

/** Orders names as a reader expects them: umlauts beside their vowels, whatever the case. */
export const byName = (name: unknown) => sql`${name} COLLATE "de-x-icu"`
