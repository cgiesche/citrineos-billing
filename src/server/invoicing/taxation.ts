import { and, asc, desc, eq, isNull } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { postgresErrorCode, refuse } from '../api/trpc.ts'
import type { SessionUser } from '../auth/sessions.ts'
import { referenceValueOn, shippedBeside } from '../billing/reference-values.ts'
import { type Day, dayOf } from '../billing/rules.ts'
import { type TaxRules, taxRegimeOn } from '../billing/tax.ts'
import type { Database, Db } from '../db/client.ts'
import { overrides, taxRegimeSettings, users } from '../db/schema.ts'
import {
  type Jurisdiction,
  type ReferenceValueSeries,
  referenceValueSeriesOf,
} from '../jurisdiction/jurisdiction.ts'
import { holdRetentionSettings, retentionHorizonYears } from '../retention/horizon.ts'
import { shortestRetentionPeriod } from '../retention/retention.ts'
import { settleDraftsToTaxRegimes } from './draft-regimes.ts'

/**
 * The Tax Regime as the Operator's dated setting, and the Overrides of
 * Reference Values (spec sections 6 and 13.5), as the database holds them.
 */

type Instance = { jurisdiction: Jurisdiction; timeZone: string; now: () => Date }

/** The Overrides the Operator has not removed. */
async function overridesInForce(db: Db) {
  return db
    .select({
      id: overrides.id,
      series: overrides.series,
      validFrom: overrides.validFrom,
      value: overrides.value,
    })
    .from(overrides)
    .where(isNull(overrides.removedAt))
}

/** What decides the tax of a line as of now: the Tax Regime settings and the Overrides. */
export async function taxRules(db: Db, jurisdiction: Jurisdiction): Promise<TaxRules> {
  return {
    jurisdiction,
    taxRegimes: await db.select().from(taxRegimeSettings),
    overrides: await overridesInForce(db),
  }
}

export function taxRegimeSettingsOf(db: Database, { jurisdiction, timeZone, now }: Instance) {
  const known = (code: string) =>
    jurisdiction.taxRegimes.some((regime) => regime.code === code) || refuse('notFound')
  /** Every Invoice Draft lies within one Tax Regime again, with its period cut to it. */
  const settleDrafts = async (tx: Db) =>
    settleDraftsToTaxRegimes(tx, await taxRules(tx, jurisdiction), { timeZone, now })
  return {
    /**
     * The Tax Regimes of the Jurisdiction, the Operator's dated choices, and
     * the regime in force today.
     */
    async get() {
      const settings = await db
        .select()
        .from(taxRegimeSettings)
        .orderBy(asc(taxRegimeSettings.validFrom))
      return {
        regimes: jurisdiction.taxRegimes.map(({ code, name, chargesVat }) => ({
          code,
          name,
          chargesVat,
        })),
        /** In force while the Operator has chosen none, and before the first choice. */
        initial: jurisdiction.taxRegimes[0].code,
        current: taxRegimeOn(jurisdiction, settings, dayOf(now(), timeZone)).code,
        settings,
      }
    },

    /** Chooses the Tax Regime from a day on; a choice for the same day is replaced. */
    async set(input: { validFrom: Day; taxRegime: string }): Promise<void> {
      known(input.taxRegime)
      await db.transaction(async (tx) => {
        await tx
          .insert(taxRegimeSettings)
          .values(input)
          .onConflictDoUpdate({
            target: taxRegimeSettings.validFrom,
            set: { taxRegime: input.taxRegime },
          })
        await settleDrafts(tx)
      })
    },

    /** Takes a choice back: the regime before it holds on. */
    async remove(validFrom: Day): Promise<void> {
      await db.transaction(async (tx) => {
        const removed = await tx
          .delete(taxRegimeSettings)
          .where(eq(taxRegimeSettings.validFrom, validFrom))
          .returning()
        if (removed.length === 0) refuse('notFound')
        await settleDrafts(tx)
      })
    },
  }
}

export function referenceValueSettings(db: Database, { jurisdiction, timeZone, now }: Instance) {
  const seriesOf = (key: string): ReferenceValueSeries =>
    referenceValueSeriesOf(jurisdiction).find((series) => series.key === key) ?? refuse('notFound')
  const retentionPeriods = Object.values(jurisdiction.retentionPeriods)
  /**
   * Refuses a change to the Overrides of a series, written just now, that
   * leaves a Retention Period shorter than the retention horizon: the sync
   * would copy the Transactions of a purged document back (spec section 3.3).
   */
  async function refuseBelowHorizon(tx: Db, series: string): Promise<void> {
    if (!retentionPeriods.some((each) => each.key === series)) return
    await holdRetentionSettings(tx)
    const shortest = shortestRetentionPeriod(
      retentionPeriods,
      await overridesInForce(tx),
      dayOf(now(), timeZone),
    )
    if (shortest !== undefined && shortest < (await retentionHorizonYears(tx)))
      refuse('retentionPeriodBelowHorizon')
  }
  return {
    /**
     * Every Reference Value the release ships, series by series, with the
     * Overrides: those in force with the shipped values beside them, and the
     * removed ones, which stay as a record.
     */
    async list() {
      const creator = alias(users, 'creator')
      const remover = alias(users, 'remover')
      const rows = await db
        .select({
          override: overrides,
          createdBy: creator.displayName,
          removedBy: remover.displayName,
        })
        .from(overrides)
        .innerJoin(creator, eq(creator.id, overrides.createdBy))
        .leftJoin(remover, eq(remover.id, overrides.removedBy))
        .orderBy(asc(overrides.validFrom), desc(overrides.createdAt))
      const inForce = rows.map((row) => row.override).filter((each) => each.removedAt === null)
      const today = dayOf(now(), timeZone)
      return referenceValueSeriesOf(jurisdiction).map((series) => ({
        key: series.key,
        name: series.name,
        unit: series.unit,
        dating: series.dating,
        source: series.source,
        /** A change of it leaves entered prices as they are: the UI warns. */
        isVatRate: series.key === jurisdiction.vatRate.key,
        shipped: [...series.shipped].sort((a, b) => a.validFrom.localeCompare(b.validFrom)),
        /** What holds today; absent where there is neither a shipped value nor an Override. */
        current: referenceValueOn(series, inForce, today) ?? null,
        overrides: rows
          .filter(({ override }) => override.series === series.key)
          .map(({ override, createdBy, removedBy }) => ({
            id: override.id,
            validFrom: override.validFrom,
            value: override.value,
            reason: override.reason,
            createdBy,
            createdAt: override.createdAt.toISOString(),
            removedBy,
            removedAt: override.removedAt?.toISOString() ?? null,
            // The shipped values stand beside an Override in force.
            ...(override.removedAt === null
              ? shippedBeside(series, override, inForce)
              : { shipped: [], differs: false }),
          })),
      }))
    },

    /** Creates an Override; it names the User. */
    async createOverride(
      input: { series: string; validFrom: Day; value: number; reason: string },
      user: SessionUser,
    ): Promise<{ id: string }> {
      const series = seriesOf(input.series)
      if (series.dating === 'calendarYear' && !input.validFrom.endsWith('-01-01'))
        refuse('overrideNotForAYear')
      try {
        return await db.transaction(async (tx) => {
          const [created] = await tx
            .insert(overrides)
            .values({ ...input, createdBy: user.id, createdAt: now() })
            .returning({ id: overrides.id })
          if (!created) throw new Error('the Override was not written')
          await refuseBelowHorizon(tx, input.series)
          return created
        })
      } catch (error) {
        // One Override in force per series and day it begins.
        if (postgresErrorCode(error) === '23505') return refuse('overrideExists')
        throw error
      }
    },

    /** Removes an Override, which stays as a record; it names the User. */
    async removeOverride(id: string, user: SessionUser): Promise<void> {
      await db.transaction(async (tx) => {
        const [removed] = await tx
          .update(overrides)
          .set({ removedBy: user.id, removedAt: now() })
          .where(and(eq(overrides.id, id), isNull(overrides.removedAt)))
          .returning({ series: overrides.series })
        if (!removed) return refuse('notFound')
        // The shipped value, or an earlier Override, holds again.
        await refuseBelowHorizon(tx, removed.series)
      })
    },
  }
}
