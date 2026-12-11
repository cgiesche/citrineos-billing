import { initTRPC, TRPCError } from '@trpc/server'
import type { FastifyBaseLogger } from 'fastify'
import type { PeriodConflict, Refusal } from '../../shared/refusals.ts'
import type { SessionUser } from '../auth/sessions.ts'
import type { Database } from '../db/client.ts'
import type { Mailer } from '../delivery/mailer.ts'
import type { Jurisdiction } from '../jurisdiction/jurisdiction.ts'
import type { SyncOperation } from '../sync/sync.ts'

/** What the procedures work with, the same for every request. */
export type Services = {
  db: Database
  sync: SyncOperation
  /** The time zone of the instance: it decides every day boundary. */
  timeZone: string
  /** The Jurisdiction of the instance: everything that depends on a country's law. */
  jurisdiction: Jurisdiction
  now: () => Date
  /** Hands emails to the mail server; absent on a download-only instance. */
  mailer: Mailer | undefined
  log: FastifyBaseLogger
}

export type Context = Services & { user: SessionUser | undefined }

/** Carries the entry a period overlaps from `refuse` to the error response. */
class OverlappedEntry extends Error {
  entry: PeriodConflict
  constructor(entry: PeriodConflict) {
    super('the period overlaps another entry')
    this.entry = entry
  }
}

// Never development mode: error responses must not carry stack traces.
const t = initTRPC.context<Context>().create({
  isDev: false,
  errorFormatter: ({ shape, error }) => ({
    ...shape,
    data: {
      ...shape.data,
      /** With the refusal `periodOverlap`: the entry that conflicts. */
      conflict: error.cause instanceof OverlappedEntry ? error.cause.entry : undefined,
    },
  }),
})

export const router = t.router

/**
 * The only procedure builder there is: every API procedure refuses a request
 * without a session. There is deliberately no public one.
 */
export const procedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user) throw new TRPCError({ code: 'UNAUTHORIZED' })
  return next({ ctx: { user: ctx.user } })
})

/** Refuses what the User asked for, with a reason the web UI has a text for. */
export function refuse(reason: Refusal): never {
  throw new TRPCError({
    code: reason === 'notFound' ? 'NOT_FOUND' : 'PRECONDITION_FAILED',
    message: reason,
  })
}

/** Refuses a period because it overlaps another entry of the Authorization, and names that entry. */
export function refuseOverlap(entry: PeriodConflict): never {
  const reason: Refusal = 'periodOverlap'
  throw new TRPCError({
    code: 'PRECONDITION_FAILED',
    message: reason,
    cause: new OverlappedEntry(entry),
  })
}

/**
 * Whether an attempt to create a Draft found nothing to put on it: no
 * Transaction, or another Draft took them in the same moment and the database
 * refused the line.
 */
export function isNoTransactionsForDraft(error: unknown): boolean {
  const reason: Refusal = 'noTransactionsForDraft'
  return (
    (error instanceof TRPCError && error.message === reason) || postgresErrorCode(error) === '23505'
  )
}

/** The code Postgres gave a failed statement, e.g. `23505` for a unique violation. */
export function postgresErrorCode(error: unknown): string | undefined {
  for (let cause = error; cause instanceof Error; cause = cause.cause) {
    const code = (cause as { code?: unknown }).code
    if (typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code)) return code
  }
  return undefined
}
