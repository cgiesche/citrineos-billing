import { initTRPC, TRPCError } from '@trpc/server'
import type { SessionUser } from '../auth/sessions.ts'

export type Context = { user: SessionUser | undefined }

// Never development mode: error responses must not carry stack traces.
const t = initTRPC.context<Context>().create({ isDev: false })

export const router = t.router

/**
 * The only procedure builder there is: every API procedure refuses a request
 * without a session. There is deliberately no public one.
 */
export const procedure = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user) throw new TRPCError({ code: 'UNAUTHORIZED' })
  return next({ ctx: { user: ctx.user } })
})
