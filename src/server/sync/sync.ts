import { type AnyColumn, sql } from 'drizzle-orm'
import { dayOf } from '../billing/rules.ts'
import type { CitrineosReader, CitrineosSnapshot } from '../citrineos/adapter.ts'
import type { Database, Db } from '../db/client.ts'
import { holdCopyForSync } from '../db/locks.ts'
import {
  authorizations,
  chargingReceiptLines,
  chargingReceipts,
  invoiceLines,
  invoices,
  type SyncProblem,
  stations,
  syncStatus,
  transactions,
} from '../db/schema.ts'
import { reviewDiscrepancies, reviewSyncedTransactions } from '../discrepancies/discrepancies.ts'
import type { CopiedFields } from '../discrepancies/rules.ts'
import { settleDrafts } from '../invoicing/drafts.ts'
import { retentionHorizonYears } from '../retention/horizon.ts'
import { firstDayTheSyncCopies } from '../retention/retention.ts'

/** What a sync did: Transactions newly copied, Authorizations and Stations seen. */
export type SyncResult = { transactions: number; authorizations: number; stations: number }

/**
 * How a sync ended. Only `done` changed the copy. `running`: another sync
 * holds the lock, so this one did nothing at all. `schemaMismatch`: CitrineOS
 * lacks tables or fields the adapter reads, so nothing was read.
 */
export type SyncOutcome =
  | ({ outcome: 'done' } & SyncResult)
  | { outcome: 'running' }
  | { outcome: 'schemaMismatch'; missing: string[] }
  | { outcome: 'failed'; error: unknown }

export type SyncStatus = {
  /** The end of the last sync that succeeded; absent before the first. */
  lastSuccessAt: Date | null
  /** The last successful sync is older than 24 hours. */
  stale: boolean
  /** Why the latest sync changed nothing; absent when it succeeded. */
  problem: SyncProblem | null
}

export type SyncOperation = ReturnType<typeof syncOperation>

const STALE_AFTER_MS = 24 * 60 * 60 * 1000

/** The value the row proposed for insertion has in a column. */
const proposed = (column: AnyColumn) => sql.raw(`excluded."${column.name}"`)

/**
 * A column of the Station on a Transaction. CitrineOS blanks the Station of a
 * Transaction when the Station is deleted: what the copy knows of it stays,
 * so that a document issued later can still name it (ADR 0013).
 */
const unlessStationGone = (column: AnyColumn) =>
  sql`CASE WHEN ${proposed(transactions.stationName)} IS NULL THEN ${column} ELSE ${proposed(column)} END`

/** The same for a column of the EVSE, which can be deleted on its own. */
const unlessEvseGone = (column: AnyColumn) =>
  sql`CASE WHEN ${proposed(transactions.citrineosEvseId)} IS NULL THEN ${column} ELSE ${proposed(column)} END`

/**
 * The same for a column of the Location. It is gone when CitrineOS holds no
 * part of it; a single part that was cleared follows CitrineOS.
 */
const unlessLocationGone = (column: AnyColumn) =>
  sql`CASE WHEN num_nonnulls(${sql.join(
    [
      transactions.locationName,
      transactions.locationStreet,
      transactions.locationPostalCode,
      transactions.locationCity,
      transactions.locationCountry,
    ].map(proposed),
    sql`, `,
  )}) = 0 THEN ${column} ELSE ${proposed(column)} END`

/**
 * The sync: the one operation behind the background poll and "Sync now". It
 * carries no User. A Postgres advisory lock, held for the length of a sync,
 * keeps two from overlapping, also across processes.
 */
export function syncOperation(
  db: Database,
  citrineos: CitrineosReader,
  now: () => Date,
  /** Decides the start day of a Transaction, and so what a Draft keeps of what the sync changed. */
  timeZone: string,
) {
  return {
    /**
     * Checks CitrineOS's schema, then copies what CitrineOS holds into the
     * billing database: either all of it or nothing. It never throws for a
     * sync that failed: the reason is in the outcome and in the status.
     */
    run(): Promise<SyncOutcome> {
      return db.transaction(async (tx) => {
        const locked = await tx.execute<{ locked: boolean }>(
          sql`SELECT pg_try_advisory_xact_lock(hashtext('citrineos-billing:sync')) AS locked`,
        )
        if (!locked.rows[0]?.locked) return { outcome: 'running' }

        const record = (values: { lastSuccessAt?: Date; problem: SyncProblem | null }) =>
          tx.insert(syncStatus).values(values).onConflictDoUpdate({
            target: syncStatus.id,
            set: values,
          })
        const at = () => now().toISOString()

        try {
          const missing = await citrineos.missingFromSchema()
          if (missing.length > 0) {
            await record({ problem: { kind: 'schemaMismatch', at: at(), missing } })
            return { outcome: 'schemaMismatch', missing }
          }
          const snapshot = await citrineos.read()
          // A savepoint: a copy that fails halfway is undone, and the reason can still be stored.
          const result = await tx.transaction(async (copying) => {
            // No Issue is under way from here on: what one froze is compared, not updated.
            await holdCopyForSync(copying)
            // A Transaction that started before the retention horizon is ignored, so
            // that a purged one is not copied back (spec section 3.3).
            const first = firstDayTheSyncCopies(
              dayOf(now(), timeZone),
              await retentionHorizonYears(copying),
            )
            const copied = await copy(
              copying,
              {
                ...snapshot,
                transactions: snapshot.transactions.filter(
                  (transaction) => dayOf(transaction.startedAt, timeZone) >= first,
                ),
              },
              now(),
            )
            // A Transaction whose quantity dropped to zero leaves its Draft (spec section 3.4).
            await settleDrafts(copying, timeZone)
            // Whatever changed an Assignment, an Exemption or a household price since is seen here at the latest.
            await reviewDiscrepancies(copying, { timeZone, now: now() })
            return copied
          })
          await record({ lastSuccessAt: now(), problem: null })
          return { outcome: 'done', ...result }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          await record({ problem: { kind: 'failed', at: at(), message } })
          return { outcome: 'failed', error }
        }
      })
    },

    async status(): Promise<SyncStatus> {
      const [row] = await db.select().from(syncStatus)
      const lastSuccessAt = row?.lastSuccessAt ?? null
      return {
        lastSuccessAt,
        stale: lastSuccessAt !== null && now().getTime() - lastSuccessAt.getTime() > STALE_AFTER_MS,
        problem: row?.problem ?? null,
      }
    },
  }
}

/**
 * Stores a snapshot. Stations and Authorizations become what CitrineOS holds
 * now. A finished Transaction without a copy gets one. A Transaction that has
 * a copy and is on no issued document follows CitrineOS in every copied field
 * (spec section 3.4), but keeps its Station and Location when CitrineOS no
 * longer holds them; one on an issued document is left as it is, and what
 * CitrineOS holds differently now is recorded as a Discrepancy (spec section
 * 5.9), unless it only describes the Station or its Location. The copy of a Transaction that CitrineOS no longer holds stays too.
 */
async function copy(tx: Db, snapshot: CitrineosSnapshot, now: Date): Promise<SyncResult> {
  if (snapshot.stations.length > 0) {
    await tx
      .insert(stations)
      .values(snapshot.stations)
      .onConflictDoUpdate({
        target: stations.citrineosId,
        set: {
          name: proposed(stations.name),
          protocol: proposed(stations.protocol),
        },
      })
  }

  if (snapshot.authorizations.length > 0) {
    await tx
      .insert(authorizations)
      .values(snapshot.authorizations)
      .onConflictDoUpdate({
        target: authorizations.citrineosId,
        set: {
          tokenValue: proposed(authorizations.tokenValue),
          tokenType: proposed(authorizations.tokenType),
          status: proposed(authorizations.status),
          citrineosName: proposed(authorizations.citrineosName),
        },
      })
  }
  const known = await tx
    .select({
      id: authorizations.id,
      citrineosId: authorizations.citrineosId,
      tokenValue: authorizations.tokenValue,
    })
    .from(authorizations)
  const authorizationOf = new Map(known.map((row) => [row.citrineosId, row.id]))
  const tokenOf = new Map(known.map((row) => [row.citrineosId, row.tokenValue]))

  // Before the copies follow CitrineOS: a Transaction on an issued document is compared, not updated.
  await reviewSyncedTransactions(
    tx,
    new Map(
      snapshot.transactions.map((transaction): [number, CopiedFields] => [
        transaction.citrineosId,
        {
          citrineosTransactionId: transaction.transactionId,
          authorization:
            transaction.citrineosAuthorizationId === null
              ? null
              : (tokenOf.get(transaction.citrineosAuthorizationId) ?? null),
          rawToken: transaction.rawToken,
          startedAt: transaction.startedAt.toISOString(),
          endedAt: transaction.endedAt?.toISOString() ?? null,
          meterStartWh: transaction.meterStartWh,
          meterStopWh: transaction.meterStopWh,
          citrineosTotalKwh: transaction.totalKwh,
          stopReason: transaction.stopReason,
        },
      ]),
    ),
    now,
  )

  let copied = 0
  if (snapshot.transactions.length > 0) {
    const stored = await tx
      .insert(transactions)
      .values(
        snapshot.transactions.map((transaction) => ({
          citrineosId: transaction.citrineosId,
          citrineosTransactionId: transaction.transactionId,
          citrineosStationId: transaction.citrineosStationId,
          authorizationId:
            transaction.citrineosAuthorizationId === null
              ? null
              : (authorizationOf.get(transaction.citrineosAuthorizationId) ?? null),
          rawToken: transaction.rawToken,
          startedAt: transaction.startedAt,
          endedAt: transaction.endedAt,
          meterStartWh: transaction.meterStartWh,
          meterStopWh: transaction.meterStopWh,
          citrineosTotalKwh: transaction.totalKwh,
          stopReason: transaction.stopReason,
          stationName: transaction.stationName,
          citrineosEvseId: transaction.evse?.citrineosId ?? null,
          evseId: transaction.evse?.evseId ?? null,
          evseNumber: transaction.evse?.number ?? null,
          locationName: transaction.location?.name ?? null,
          locationStreet: transaction.location?.street ?? null,
          locationPostalCode: transaction.location?.postalCode ?? null,
          locationCity: transaction.location?.city ?? null,
          locationCountry: transaction.location?.country ?? null,
        })),
      )
      .onConflictDoUpdate({
        target: transactions.citrineosId,
        set: {
          citrineosTransactionId: proposed(transactions.citrineosTransactionId),
          citrineosStationId: unlessStationGone(transactions.citrineosStationId),
          authorizationId: proposed(transactions.authorizationId),
          // The token of a Transaction without an Authorization comes from a log
          // of CitrineOS that does not keep it for good: a token once copied stays.
          rawToken: sql`COALESCE(${proposed(transactions.rawToken)}, ${transactions.rawToken})`,
          startedAt: proposed(transactions.startedAt),
          endedAt: proposed(transactions.endedAt),
          meterStartWh: proposed(transactions.meterStartWh),
          meterStopWh: proposed(transactions.meterStopWh),
          citrineosTotalKwh: proposed(transactions.citrineosTotalKwh),
          stopReason: proposed(transactions.stopReason),
          stationName: unlessStationGone(transactions.stationName),
          citrineosEvseId: unlessEvseGone(transactions.citrineosEvseId),
          evseId: unlessEvseGone(transactions.evseId),
          evseNumber: unlessEvseGone(transactions.evseNumber),
          locationName: unlessLocationGone(transactions.locationName),
          locationStreet: unlessLocationGone(transactions.locationStreet),
          locationPostalCode: unlessLocationGone(transactions.locationPostalCode),
          locationCity: unlessLocationGone(transactions.locationCity),
          locationCountry: unlessLocationGone(transactions.locationCountry),
        },
        setWhere: sql`NOT EXISTS (
          SELECT 1 FROM ${invoiceLines}
          JOIN ${invoices} ON ${invoices.id} = ${invoiceLines.invoiceId}
          WHERE ${invoiceLines.transactionId} = ${transactions.id} AND ${invoices.state} = 'issued'
            AND NOT ${invoiceLines.released}
        ) AND NOT EXISTS (
          SELECT 1 FROM ${chargingReceiptLines}
          JOIN ${chargingReceipts} ON ${chargingReceipts.id} = ${chargingReceiptLines.chargingReceiptId}
          WHERE ${chargingReceiptLines.transactionId} = ${transactions.id} AND ${chargingReceipts.state} = 'issued'
            AND NOT ${chargingReceiptLines.released}
        )`,
      })
      // `xmax` is 0 on a row this statement inserted, and set on one it updated.
      .returning({ isNew: sql<boolean>`xmax = 0` })
    copied = stored.filter((row) => row.isNew).length
  }

  return {
    transactions: copied,
    authorizations: snapshot.authorizations.length,
    stations: snapshot.stations.length,
  }
}
