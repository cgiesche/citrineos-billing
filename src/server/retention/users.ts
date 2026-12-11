import { asc, eq, sql } from 'drizzle-orm'
import { postgresErrorCode, refuse } from '../api/trpc.ts'
import type { Database, Db } from '../db/client.ts'
import { users } from '../db/schema.ts'

/**
 * The User list, and how long a User record lives (spec section 11): as long
 * as a retained act names it. A User who never performed a recorded act can
 * be deleted by any User; no record is ever changed here.
 */

/**
 * The Users a retained act names. An act is every row that refers to a User,
 * whatever table holds it, so that an act a later version records counts
 * without a change here. A session is not an act.
 */
export async function usersNamedByActs(db: Db): Promise<Set<string>> {
  const references = await db.execute<{ table: string; column: string }>(sql`
    SELECT quote_ident(referring.relname) AS "table", quote_ident(attribute.attname) AS "column"
    FROM pg_constraint AS reference
    JOIN pg_class AS referring ON referring.oid = reference.conrelid
    JOIN pg_attribute AS attribute
      ON attribute.attrelid = reference.conrelid AND attribute.attnum = reference.conkey[1]
    WHERE reference.contype = 'f'
      AND reference.confrelid = 'users'::regclass
      AND reference.conrelid <> 'sessions'::regclass
  `)
  const named = new Set<string>()
  for (const { table, column } of references.rows) {
    const rows = await db.execute<{ id: string }>(
      sql`SELECT DISTINCT ${sql.raw(column)} AS id FROM ${sql.raw(table)} WHERE ${sql.raw(column)} IS NOT NULL`,
    )
    for (const row of rows.rows) named.add(row.id)
  }
  return named
}

/**
 * Deletes, of the given Users, each that no retained act names any more: a
 * User record goes with the Purge of the last act that names it.
 */
export async function deleteUsersWithoutActs(db: Db, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return
  const named = await usersNamedByActs(db)
  for (const id of new Set(ids)) {
    if (!named.has(id)) await db.delete(users).where(eq(users.id, id))
  }
}

export function userList(db: Database) {
  return {
    /** Every User, by name, with whether a retained act names it; one that none names can be deleted. */
    async list() {
      const named = await usersNamedByActs(db)
      const rows = await db.select().from(users).orderBy(asc(users.displayName), asc(users.id))
      return rows.map((user) => ({
        id: user.id,
        displayName: user.displayName,
        email: user.email,
        firstLoginAt: user.firstLoginAt.toISOString(),
        lastLoginAt: user.lastLoginAt.toISOString(),
        deletable: !named.has(user.id),
      }))
    },

    /** Deletes a User who never performed a recorded act, with its sessions. Refused for any other. */
    async delete(id: string): Promise<void> {
      await db.transaction(async (tx) => {
        const [user] = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.id, id))
          .for('update')
        if (!user) return refuse('notFound')
        if ((await usersNamedByActs(tx)).has(id)) return refuse('userHasActs')
        try {
          // A savepoint: an act recorded this very moment refuses the delete, and that is told apart.
          await tx.transaction((deleting) => deleting.delete(users).where(eq(users.id, id)))
        } catch (error) {
          if (postgresErrorCode(error) === '23503') return refuse('userHasActs')
          throw error
        }
      })
    },
  }
}
