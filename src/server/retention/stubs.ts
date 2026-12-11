import { eq, inArray } from 'drizzle-orm'
import type { Day } from '../billing/rules.ts'
import type { Db } from '../db/client.ts'
import { documentStubs } from '../db/schema.ts'

/**
 * A purged document as a remaining one still names it (spec section 12.4):
 * the number and the date of Issue its stub kept. There is nothing to open.
 */
export async function purgedDocument(
  db: Db,
  id: string,
): Promise<{ number: string; issuedOn: Day } | undefined> {
  const [stub] = await db
    .select({ number: documentStubs.number, issuedOn: documentStubs.issuedOn })
    .from(documentStubs)
    .where(eq(documentStubs.id, id))
  return stub
}

/** The numbers of the purged documents among these, by the id the stubs kept. */
export async function purgedNumbers(db: Db, ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map()
  const stubs = await db
    .select({ id: documentStubs.id, number: documentStubs.number })
    .from(documentStubs)
    .where(inArray(documentStubs.id, [...ids]))
  return new Map(stubs.map((stub) => [stub.id, stub.number]))
}
