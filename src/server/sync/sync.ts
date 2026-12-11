import { sql } from 'drizzle-orm'
import type { CitrineosReader } from '../citrineos/adapter.ts'
import type { Database } from '../db/client.ts'
import { authorizations, stations, transactions } from '../db/schema.ts'

/** What a sync did: Transactions newly copied, Authorizations and Stations seen. */
export type SyncResult = { transactions: number; authorizations: number; stations: number }

/**
 * Copies what CitrineOS holds into the billing database: every finished
 * Transaction that has no copy yet, and the Authorizations and Stations as
 * they are now. Either all of a sync is stored or nothing. A Transaction that
 * already has a copy is left alone, so syncing twice copies nothing twice.
 */
export async function syncFromCitrineos(
  db: Database,
  citrineos: CitrineosReader,
): Promise<SyncResult> {
  const snapshot = await citrineos.read()

  return db.transaction(async (tx) => {
    if (snapshot.stations.length > 0) {
      await tx
        .insert(stations)
        .values(snapshot.stations)
        .onConflictDoUpdate({
          target: stations.citrineosId,
          set: {
            name: sql`excluded.name`,
            protocol: sql`excluded.protocol`,
            meterSerialNumber: sql`excluded.meter_serial_number`,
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
            tokenValue: sql`excluded.token_value`,
            tokenType: sql`excluded.token_type`,
            status: sql`excluded.status`,
            citrineosName: sql`excluded.citrineos_name`,
          },
        })
    }
    const known = await tx
      .select({ id: authorizations.id, citrineosId: authorizations.citrineosId })
      .from(authorizations)
    const authorizationOf = new Map(known.map((row) => [row.citrineosId, row.id]))

    let copied = 0
    if (snapshot.transactions.length > 0) {
      const inserted = await tx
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
            meterSerialNumber: transaction.meterSerialNumber,
            locationName: transaction.location?.name ?? null,
            locationStreet: transaction.location?.street ?? null,
            locationPostalCode: transaction.location?.postalCode ?? null,
            locationCity: transaction.location?.city ?? null,
            locationCountry: transaction.location?.country ?? null,
          })),
        )
        .onConflictDoNothing({ target: transactions.citrineosId })
        .returning({ id: transactions.id })
      copied = inserted.length
    }

    return {
      transactions: copied,
      authorizations: snapshot.authorizations.length,
      stations: snapshot.stations.length,
    }
  })
}
