import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Api, apiOf } from '../support/api.ts'
import { startTestApp, type TestApp } from '../support/app.ts'

const count = 50_000

/**
 * Five years of a busy instance, written straight into the database: 100
 * Authorizations of which 95 are assigned to a Customer each, 3 exempt and 2
 * neither, and 50,000 Transactions evenly from March 2022 to February 2027.
 * Those of the assigned until January 2027 are on issued Invoices.
 */
describe('tens of thousands of Transactions', () => {
  let t: TestApp
  let api: Api
  const times: Record<string, number> = {}

  /** Calls a procedure and keeps how long it took. */
  const timed = async <T>(name: string, procedure: string, input?: unknown): Promise<T> => {
    await api.query(procedure, input)
    const start = performance.now()
    const answer = await api.query<T>(procedure, input)
    times[name] = Math.round(performance.now() - start)
    return answer
  }

  beforeAll(async () => {
    t = await startTestApp({ startAt: new Date('2027-03-01T08:00:00Z') })
    t.provider.signInAs({
      subject: 'user-erika',
      name: 'Erika Mustermann',
      email: 'erika@example.test',
      claims: { groups: ['billing-users'] },
    })
    const browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)
    // Without the triggers, which want an Issue with everything on it.
    await t.database.pool.query(`BEGIN;
      SET LOCAL session_replication_role = replica;
      INSERT INTO customers (kind, name, created_at)
      SELECT 'private', 'Kunde ' || n, now() FROM generate_series(1, 95) n;
      INSERT INTO authorizations (citrineos_id, token_value)
      SELECT n, 'TOKEN' || lpad(n::text, 3, '0') FROM generate_series(1, 100) n;
      INSERT INTO assignments (authorization_id, customer_id, billing_mode, valid_from)
      SELECT a.id, c.id, 'invoiced', '2022-01-01'
      FROM authorizations a JOIN customers c ON c.customer_number = 10000 + a.citrineos_id;
      INSERT INTO exemptions (authorization_id, valid_from)
      SELECT id, '2022-01-01' FROM authorizations WHERE citrineos_id BETWEEN 96 AND 98;
      INSERT INTO transactions (citrineos_id, citrineos_transaction_id, authorization_id, started_at,
        ended_at, meter_start_wh, meter_stop_wh, station_name)
      SELECT n, n::text, a.id, s.started_at, s.started_at + interval '2 hours', 0,
        CASE WHEN n % 1000 <> 7 THEN 10000 END, 'Station'
      FROM generate_series(1, ${count}) n
      CROSS JOIN LATERAL (SELECT timestamptz '2022-03-01T06:00:00Z'
        + (interval '1826 days') * (n - 1) / ${count} AS started_at) s
      JOIN authorizations a ON a.citrineos_id = 1 + n % 100;
      INSERT INTO invoices (customer_id, state, period_from, period_to, created_at,
        number, issued_on, issued_at, issued_by, jurisdiction, time_zone, currency, language,
        tax_regime, price_kind, seller, buyer, payment_term_days, due_on,
        total_gross_cents, total_vat_cents, total_net_cents, vat_breakdown, pdf, pdf_sha256)
      SELECT c.id, 'issued', m, (m + interval '1 month - 1 day')::date, m,
        'RE-' || to_char(m, 'YYYYMM') || '-' || c.customer_number, m, m,
        (SELECT id FROM users LIMIT 1), 'DE', 'Europe/Berlin', 'EUR', 'de', 'regularVat', 'gross', '{}',
        jsonb_build_object('name', c.name), 14, m, 119, 19, 100, '[]', '', ''
      FROM customers c, generate_series(date '2022-03-01', date '2027-01-01', interval '1 month') m;
      INSERT INTO invoice_lines (invoice_id, transaction_id)
      SELECT i.id, x.id FROM transactions x
      JOIN assignments a ON a.authorization_id = x.authorization_id
      JOIN invoices i ON i.customer_id = a.customer_id
        AND i.period_from = date_trunc('month', x.started_at AT TIME ZONE 'UTC')::date
      WHERE x.meter_stop_wh IS NOT NULL;
      COMMIT;
      ANALYZE`)
  })
  afterAll(() => {
    console.info('milliseconds with 50,000 Transactions:', JSON.stringify(times))
    return t.stop()
  })

  type Answer = { rows: { id: string; condition: string }[]; total: number }
  const lastYear = { from: '2026-03-02', to: '2027-03-01' }

  it('are listed page by page, with a period and across all periods', async () => {
    const year = await timed<Answer>('list, twelve months', 'transactions.list', lastYear)
    expect(year.rows).toHaveLength(25)
    expect(year.total).toBeGreaterThan(9_900)
    expect(year.total).toBeLessThan(10_100)
    const all = await timed<Answer>('list, all periods', 'transactions.list')
    expect(all.total).toBe(count)
    await timed('list, last page', 'transactions.list', { page: count / 25 })
  })

  it('are found by condition, and none outside the period is overlooked', async () => {
    const held = await timed<Answer>('held, twelve months', 'transactions.list', {
      ...lastYear,
      condition: 'held',
    })
    const everHeld = await timed<Answer>('held, all periods', 'transactions.list', {
      condition: 'held',
    })
    expect(everHeld.total).toBe(count / 1000)
    const unassigned = await timed<Answer>('unassigned, twelve months', 'transactions.list', {
      ...lastYear,
      condition: 'unassigned',
    })
    const everUnassigned = await timed<Answer>('unassigned, all periods', 'transactions.list', {
      condition: 'unassigned',
    })
    // Two of the hundred Authorizations.
    expect(everUnassigned.total).toBe(count / 50)
    expect(await timed('outside the period', 'transactions.outsidePeriod', lastYear)).toEqual({
      unassigned: everUnassigned.total - unassigned.total,
      held: everHeld.total - held.total,
    })
    await timed('on an issued document, all periods', 'transactions.list', {
      condition: 'onIssuedDocument',
    })
  })

  it('do not hold up the Overview, the Unassigned list or a Customer page', async () => {
    const { counts } = await timed<{ counts: Record<string, number> }>(
      'overview',
      'documents.overview',
    )
    expect(counts).toMatchObject({ unassignedTransactions: count / 50, heldTransactions: 50 })
    expect(await timed('unassigned list', 'transactions.unassigned')).toHaveLength(2)
    const { rows } = await api.query<{ rows: { id: string }[] }>('customers.list')
    const customerId = rows[0]?.id
    await timed('customer page', 'customers.get', { id: customerId })
    const own = await timed<Answer>('list of a Customer', 'transactions.list', { customerId })
    expect(own.total).toBe(count / 100)
  })

  it('take less time than deriving the condition of nearly all of them', () => {
    // Compared with each other, since a busy machine slows all of them down alike.
    const { 'on an issued document, all periods': nearlyAll = 0, ...others } = times
    expect(Object.entries(others).filter(([, milliseconds]) => milliseconds > nearlyAll)).toEqual(
      [],
    )
  })
})
