import { and, asc, eq, ne } from 'drizzle-orm'
import { z } from 'zod'
import { meteringStatements } from '../../shared/metering-statement.ts'
import { stations, users } from '../db/schema.ts'
import { id } from './inputs.ts'
import { procedure, refuse, router } from './trpc.ts'

export const stationsRouter = router({
  /**
   * Every Station the sync has seen, by name. All of it is CitrineOS's but
   * the Metering Statement, with the User who last changed it and when.
   */
  list: procedure.query(async ({ ctx }) => {
    const rows = await ctx.db
      .select({ station: stations, changedBy: users.displayName })
      .from(stations)
      .leftJoin(users, eq(users.id, stations.meteringStatementChangedBy))
      .orderBy(asc(stations.name), asc(stations.citrineosId))
    return rows.map(({ station, changedBy }) => ({
      id: station.id,
      name: station.name,
      protocol: station.protocol,
      meterSerialNumber: station.meterSerialNumber,
      meteringStatement: station.meteringStatement,
      meteringStatementChangedBy: changedBy,
      meteringStatementChangedAt: station.meteringStatementChangedAt?.toISOString() ?? null,
    }))
  }),

  /**
   * Changes the Metering Statement of a Station, the Operator's own
   * declaration, and records the User and the time (spec section 11). Setting
   * the statement it already has is no change and records nothing.
   */
  setMeteringStatement: procedure
    .input(id.extend({ meteringStatement: z.enum(meteringStatements) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.transaction(async (tx) => {
        const [station] = await tx
          .select({ id: stations.id })
          .from(stations)
          .where(eq(stations.id, input.id))
          .for('update')
        if (!station) return refuse('notFound')
        await tx
          .update(stations)
          .set({
            meteringStatement: input.meteringStatement,
            meteringStatementChangedBy: ctx.user.id,
            meteringStatementChangedAt: ctx.now(),
          })
          .where(
            and(eq(stations.id, input.id), ne(stations.meteringStatement, input.meteringStatement)),
          )
      })
    }),
})
