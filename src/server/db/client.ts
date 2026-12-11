import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'
import * as schema from './schema.ts'

const migrationsFolder = fileURLToPath(new URL('../../../migrations', import.meta.url))

export async function openDatabase(url: string) {
  const pool = new pg.Pool({ connectionString: url })
  const db = drizzle(pool, { schema })
  return {
    db,
    pool,
    /** Applies every checked-in migration that this database has not seen yet. */
    migrate: () => migrate(db, { migrationsFolder }),
    close: () => pool.end(),
  }
}

export type Database = Awaited<ReturnType<typeof openDatabase>>['db']

/** The database, or a transaction on it. */
export type Db = Database | Parameters<Parameters<Database['transaction']>[0]>[0]
