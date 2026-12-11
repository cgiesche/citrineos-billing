import { z } from 'zod'
import { operator } from '../db/schema.ts'
import { germany } from '../jurisdiction/germany.ts'
import { address } from './inputs.ts'
import { procedure, router } from './trpc.ts'

const settings = z.object({
  companyName: z.string().trim().max(200),
  ...address,
  /** The one tax identifier of the Operator; an empty value means none. */
  taxIdentifier: z.object({
    scheme: z.enum(germany.operatorTaxIdentifierSchemes),
    value: z.string().trim().max(50),
  }),
})

export const operatorRouter = router({
  /** The Operator's company master data, as far as the settings form holds it. */
  get: procedure.query(async ({ ctx }) => {
    const [row] = await ctx.db.select().from(operator)
    const identifier = row?.taxIdentifiers[0]
    return {
      companyName: row?.companyName ?? '',
      street: row?.street ?? '',
      postalCode: row?.postalCode ?? '',
      city: row?.city ?? '',
      // An Operator under German law is most likely in Germany.
      country: row?.country || germany.code,
      taxIdentifier: {
        scheme: identifier?.scheme ?? germany.operatorTaxIdentifierSchemes[0],
        value: identifier?.value ?? '',
      },
    }
  }),

  save: procedure.input(settings).mutation(async ({ ctx, input }) => {
    const { taxIdentifier, ...data } = input
    const taxIdentifiers = taxIdentifier.value === '' ? [] : [taxIdentifier]
    await ctx.db
      .insert(operator)
      .values({ ...data, taxIdentifiers })
      .onConflictDoUpdate({ target: operator.id, set: { ...data, taxIdentifiers } })
  }),
})
