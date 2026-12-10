import { procedure, router } from './trpc.ts'

export const appRouter = router({
  session: router({
    /** The logged-in User, as the layout shows them. */
    me: procedure.query(({ ctx }) => ({
      displayName: ctx.user.displayName,
      email: ctx.user.email,
    })),
  }),
})

export type AppRouter = typeof appRouter
