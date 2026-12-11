import { sql } from 'drizzle-orm'
import type { Db } from '../db/client.ts'
import { DEFAULT_RETENTION_HORIZON_YEARS, retentionHorizon } from '../db/schema.ts'

/** The retention horizon in years: what the Operator set, otherwise the default (spec section 12.3). */
export async function retentionHorizonYears(db: Db): Promise<number> {
  const [row] = await db.select({ years: retentionHorizon.years }).from(retentionHorizon)
  return row?.years ?? DEFAULT_RETENTION_HORIZON_YEARS
}

/**
 * Held by whatever changes the retention horizon or a Retention Period, until
 * its transaction ends: the two are checked against each other, so one waits
 * for the other.
 */
export async function holdRetentionSettings(tx: Db): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('citrineos-billing:retention'))`)
}

/** Writes the retention horizon. It names no User (spec section 11). */
export async function writeRetentionHorizonYears(tx: Db, years: number): Promise<void> {
  await tx
    .insert(retentionHorizon)
    .values({ years })
    .onConflictDoUpdate({ target: retentionHorizon.id, set: { years } })
}
