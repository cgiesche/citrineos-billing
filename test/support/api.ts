import type { FastifyInstance } from 'fastify'
import type { Browser } from './browser.ts'

/** The API refused: `message` is what the procedure said, `code` tRPC's error code. */
export class ApiRefusal extends Error {
  code: string
  /** The entry a period overlaps, where that is why the API refused. */
  conflict: unknown
  constructor(message: string, code: string, conflict?: unknown) {
    super(message)
    this.code = code
    this.conflict = conflict
  }
}

type Answer = {
  result?: { data: unknown }
  error?: { message: string; data?: { code?: string; conflict?: unknown } }
}

/** Calls API procedures the way the web UI does, with the session of a test browser. */
export function apiOf(app: FastifyInstance, browser: Browser) {
  const unwrap = <T>(page: { status: number; json: () => unknown }): T => {
    const answer = page.json() as Answer
    if (page.status !== 200 || !answer.result) {
      throw new ApiRefusal(
        answer.error?.message ?? `status ${page.status}`,
        answer.error?.data?.code ?? '',
        answer.error?.data?.conflict,
      )
    }
    return answer.result.data as T
  }
  const api = {
    /** All rows of a paged list, page by page. */
    async all<T = unknown>(procedure: string, input: Record<string, unknown> = {}): Promise<T[]> {
      const rows: T[] = []
      for (let page = 1; ; page += 1) {
        const answer = await api.query<{ rows: T[]; total: number }>(procedure, {
          ...input,
          page,
          size: 100,
        })
        rows.push(...answer.rows)
        if (page * 100 >= answer.total) return rows
      }
    },
    async query<T = unknown>(procedure: string, input?: unknown): Promise<T> {
      const search =
        input === undefined ? '' : `?input=${encodeURIComponent(JSON.stringify(input))}`
      return unwrap<T>(await browser.get(`/trpc/${procedure}${search}`))
    },
    async mutate<T = unknown>(procedure: string, input?: unknown): Promise<T> {
      // As the tRPC client sends it: JSON, and no body at all without an input.
      const response = await app.inject({
        method: 'POST',
        url: `/trpc/${procedure}`,
        cookies: browser.cookies(),
        headers: { 'content-type': 'application/json' },
        ...(input === undefined ? {} : { payload: JSON.stringify(input) }),
      })
      return unwrap<T>({ status: response.statusCode, json: () => response.json() })
    },
  }
  return api
}

export type Api = ReturnType<typeof apiOf>
