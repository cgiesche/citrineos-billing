import { eq } from 'drizzle-orm'
import type { Database } from './db/client.ts'
import { chargingReceipts, invoices } from './db/schema.ts'
import type { Jurisdiction } from './jurisdiction/jurisdiction.ts'

/** The instance: its clock, its time zone and its Jurisdiction. */
export type Instance = { timeZone: string; now: () => Date; jurisdiction: Jurisdiction }

/**
 * Why the service must not start with this configuration, if it must not.
 * The Jurisdiction governs every document, and the time zone decides every
 * day and printed time of one, so both are fixed once the first document is
 * issued (spec sections 3.6 and 13.1). Before that either may change: a day is
 * stored nowhere but derived from the stored timestamps whenever it is needed.
 */
export async function refusalToStart(
  db: Database,
  config: { timeZone: string; jurisdiction: string },
): Promise<string | undefined> {
  const issued = [
    ...(await db
      .selectDistinct({ timeZone: invoices.timeZone, jurisdiction: invoices.jurisdiction })
      .from(invoices)
      .where(eq(invoices.state, 'issued'))),
    ...(await db
      .selectDistinct({
        timeZone: chargingReceipts.timeZone,
        jurisdiction: chargingReceipts.jurisdiction,
      })
      .from(chargingReceipts)
      .where(eq(chargingReceipts.state, 'issued'))),
  ]
  const otherJurisdiction = issued.find(({ jurisdiction }) => jurisdiction !== config.jurisdiction)
  if (otherJurisdiction)
    return `JURISDICTION is ${config.jurisdiction}, but documents were issued with ${otherJurisdiction.jurisdiction}. The Jurisdiction is fixed once the first document is issued; set it back, or start a new instance.`
  const otherTimeZone = issued.find(({ timeZone }) => timeZone !== config.timeZone)
  if (otherTimeZone)
    return `TIME_ZONE is ${config.timeZone}, but documents were issued with ${otherTimeZone.timeZone}. The time zone is fixed once the first document is issued; set it back, or start a new instance.`
  return undefined
}
