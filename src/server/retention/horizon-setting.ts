import { refuse } from '../api/trpc.ts'
import { dayOf } from '../billing/rules.ts'
import type { Database, Db } from '../db/client.ts'
import { DEFAULT_RETENTION_HORIZON_YEARS } from '../db/schema.ts'
import type { Instance } from '../instance.ts'
import { taxRules } from '../invoicing/taxation.ts'
import {
  holdRetentionSettings,
  retentionHorizonYears,
  writeRetentionHorizonYears,
} from './horizon.ts'
import { firstDayTheSyncCopies, shortestRetentionPeriod } from './retention.ts'

/**
 * The retention horizon as the Operator's setting (spec section 12.3). It is
 * never longer than the shortest Retention Period: otherwise the sync would
 * copy the Transactions of a purged document back, and they would be billed
 * again (spec section 3.3).
 */
export function retentionHorizonSetting(db: Database, { jurisdiction, timeZone, now }: Instance) {
  const today = () => dayOf(now(), timeZone)
  const longest = async (from: Db) =>
    shortestRetentionPeriod(
      Object.values(jurisdiction.retentionPeriods),
      (await taxRules(from, jurisdiction)).overrides,
      today(),
    )
  return {
    /**
     * The retention horizon in years, its default, the most it can be set
     * to, and the first start day the sync still copies as of today.
     */
    async get() {
      const years = await retentionHorizonYears(db)
      return {
        years,
        defaultYears: DEFAULT_RETENTION_HORIZON_YEARS,
        /** The shortest Retention Period; absent where none is in force. */
        longestYears: (await longest(db)) ?? null,
        syncFrom: firstDayTheSyncCopies(today(), years),
      }
    },

    /** Sets the retention horizon. It names no User. */
    async set(years: number): Promise<void> {
      await db.transaction(async (tx) => {
        await holdRetentionSettings(tx)
        const most = await longest(tx)
        if (most !== undefined && years > most) refuse('horizonBeyondRetentionPeriod')
        await writeRetentionHorizonYears(tx, years)
      })
    },
  }
}
