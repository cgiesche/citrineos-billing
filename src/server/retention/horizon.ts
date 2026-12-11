import type { Db } from '../db/client.ts'
import { DEFAULT_RETENTION_HORIZON_YEARS, retentionHorizon } from '../db/schema.ts'

/** The retention horizon in years: what the Operator set, otherwise the default (spec section 12.3). */
export async function retentionHorizonYears(db: Db): Promise<number> {
  const [row] = await db.select({ years: retentionHorizon.years }).from(retentionHorizon)
  return row?.years ?? DEFAULT_RETENTION_HORIZON_YEARS
}

/** Sets the retention horizon. It names no User (spec section 11). */
export async function setRetentionHorizonYears(db: Db, years: number): Promise<void> {
  await db
    .insert(retentionHorizon)
    .values({ years })
    .onConflictDoUpdate({ target: retentionHorizon.id, set: { years } })
}
