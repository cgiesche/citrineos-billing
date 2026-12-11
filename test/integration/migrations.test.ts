import { expect, inject, it } from 'vitest'
import { openDatabase } from '../../src/server/db/client.ts'
import { createEmptyDatabase } from '../support/postgres.ts'

it('applies the checked-in migrations to an empty database, and again without change', async () => {
  const url = await createEmptyDatabase(inject('postgresUrl'))

  const first = await openDatabase(url)
  await first.migrate()
  const tables = await first.pool.query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1`,
  )
  await first.close()

  expect(tables.rows.map((row) => row.table_name)).toEqual([
    'assignments',
    'authorizations',
    'charging_receipt_lines',
    'charging_receipts',
    'cost_basis_changes',
    'customers',
    'deliveries',
    'discrepancies',
    'dismissals',
    'document_stubs',
    'exemptions',
    'household_prices',
    'invoice_lines',
    'invoices',
    'login_attempts',
    'logos',
    'number_counters',
    'number_ranges',
    'operator',
    'overrides',
    'price_versions',
    'releases',
    'retention_horizon',
    'sessions',
    'stations',
    'sync_status',
    'tariffs',
    'tax_regime_settings',
    'transactions',
    'users',
  ])

  // A second start finds nothing to do.
  const second = await openDatabase(url)
  await expect(second.migrate()).resolves.toBeUndefined()
  await second.close()
})
