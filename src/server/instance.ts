import { and, eq, ne } from 'drizzle-orm'
import type { Config } from './config.ts'
import type { Database } from './db/client.ts'
import { invoices } from './db/schema.ts'

/**
 * Why the service must not start with this configuration, if it must not.
 * The time zone decides every day and printed time of a document, so it is
 * fixed once the first document is issued (spec section 3.6).
 */
export async function refusalToStart(
  db: Database,
  config: Pick<Config, 'timeZone'>,
): Promise<string | undefined> {
  const [other] = await db
    .selectDistinct({ timeZone: invoices.timeZone })
    .from(invoices)
    .where(and(eq(invoices.state, 'issued'), ne(invoices.timeZone, config.timeZone)))
    .limit(1)
  if (!other) return undefined
  return `TIME_ZONE is ${config.timeZone}, but documents were issued with ${other.timeZone}. The time zone is fixed once the first document is issued; set it back, or start a new instance.`
}
