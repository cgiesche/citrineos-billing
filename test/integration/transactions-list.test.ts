import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { transactionConditions } from '../../src/shared/conditions.ts'
import { type Api, apiOf } from '../support/api.ts'
import { startTestApp, type TestApp } from '../support/app.ts'

type Row = {
  id: string
  citrineosTransactionId: string
  condition: string
  customer: { id: string } | null
}
type Answer = {
  rows: Row[]
  total: number
  page: number
  customer: { id: string; name: string } | null
  authorization: { id: string; label: string } | null
}

/**
 * Written straight into the database, in the time zone Europe/Berlin. The
 * first Authorization went from the first Customer to the second on 15 July
 * 2026; the second is exempt, the third neither, the fourth receipt-only, and the
 * fifth that of an Archived Customer. Of the third there are 60
 * Transactions of 2020.
 */
describe('the Transactions list', () => {
  let t: TestApp
  let api: Api
  let all: Row[]
  const ids: Record<string, string> = {}

  const list = (input?: Record<string, unknown>) => api.query<Answer>('transactions.list', input)
  const names = (rows: Row[]) => rows.map((row) => row.citrineosTransactionId)

  beforeAll(async () => {
    t = await startTestApp({ startAt: new Date('2027-01-10T08:00:00Z') })
    t.provider.signInAs({
      subject: 'user-erika',
      name: 'Erika Mustermann',
      email: 'erika@example.test',
      claims: { groups: ['billing-users'] },
    })
    const browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)
    await t.database.pool.query(`BEGIN;
      SET LOCAL session_replication_role = replica;
      INSERT INTO customers (kind, name, created_at)
      VALUES ('private', 'Erste', now()), ('private', 'Zweite', now()), ('private', 'Dritte', now());
      INSERT INTO customers (kind, name, created_at, archived_at) VALUES ('private', 'Vierte', now(), now());
      INSERT INTO authorizations (citrineos_id, token_value) VALUES (1, 'EINS'), (2, 'ZWEI'), (3, 'DREI'), (4, 'VIER'), (5, 'FUENF');
      INSERT INTO price_versions (tariff_id, valid_from, energy_price)
      SELECT id, '2026-09-01', 0.45 FROM tariffs WHERE is_default;
      INSERT INTO stations (citrineos_id, name) VALUES (1, 'Hof'), (2, 'Tor');
      INSERT INTO assignments (authorization_id, customer_id, billing_mode, valid_from, valid_to)
      SELECT a.id, c.id, 'invoiced'::billing_mode, date '2026-01-01', date '2026-07-14'
      FROM authorizations a, customers c WHERE a.citrineos_id = 1 AND c.name = 'Erste'
      UNION ALL SELECT a.id, c.id, 'invoiced'::billing_mode, date '2026-07-15', NULL
      FROM authorizations a, customers c WHERE a.citrineos_id = 1 AND c.name = 'Zweite';
      INSERT INTO assignments (authorization_id, customer_id, billing_mode, valid_from)
      SELECT a.id, c.id, 'invoiced', '2026-01-01'
      FROM authorizations a, customers c WHERE a.citrineos_id = 5 AND c.name = 'Vierte';
      INSERT INTO assignments (authorization_id, customer_id, billing_mode, cost_basis_method, valid_from)
      SELECT a.id, c.id, 'receiptOnly', 'quantityOnly', '2026-01-01'
      FROM authorizations a, customers c WHERE a.citrineos_id = 4 AND c.name = 'Dritte';
      INSERT INTO exemptions (authorization_id, valid_from)
      SELECT id, '2020-01-01' FROM authorizations WHERE citrineos_id = 2;
      INSERT INTO transactions (citrineos_id, citrineos_transaction_id, citrineos_station_id,
        station_name, authorization_id, started_at, ended_at, meter_start_wh, meter_stop_wh)
      SELECT v.n, v.name, v.station, 'Ladestation', a.id, v.at, v.at + interval '1 hour', 0, v.stop
      FROM (VALUES
        (1, 'Ende Juni', 1, 1, timestamptz '2026-06-30T21:59:59Z', 5000),
        (2, 'Anfang Juli', 1, 1, timestamptz '2026-06-30T22:00:00Z', 5000),
        (3, 'Vor dem Wechsel', 2, 1, timestamptz '2026-07-14T21:59:59Z', 5000),
        (4, 'Nach dem Wechsel', 2, 1, timestamptz '2026-07-14T22:00:00Z', 5000),
        (5, 'Ende Juli', 1, 2, timestamptz '2026-07-31T21:59:59Z', 5000),
        (6, 'Anfang August', 1, 3, timestamptz '2026-07-31T22:00:00Z', 5000),
        (7, 'Silvester', 1, 1, timestamptz '2026-12-31T22:59:59Z', NULL),
        (8, 'Neujahr', 1, 1, timestamptz '2026-12-31T23:00:00Z', 0),
        (9, 'Auf Rechnung', 1, 1, timestamptz '2026-08-10T10:00:00Z', 5000),
        (10, 'Auf Entwurf', 1, 1, timestamptz '2026-08-11T10:00:00Z', 5000),
        (11, 'Verworfen', 1, 3, timestamptz '2026-08-12T10:00:00Z', 5000),
        (12, 'Bepreist', 1, 1, timestamptz '2026-09-10T10:00:00Z', 5000),
        (13, 'Firmenwagen', 1, 4, timestamptz '2026-09-11T10:00:00Z', 5000),
        (14, 'Auf Ladebeleg-Entwurf', 1, 4, timestamptz '2026-09-12T10:00:00Z', 5000),
        (15, 'Archiviert', 1, 5, timestamptz '2026-09-13T10:00:00Z', 5000)
      ) v (n, name, station, authorization_no, at, stop)
      JOIN authorizations a ON a.citrineos_id = v.authorization_no;
      INSERT INTO transactions (citrineos_id, citrineos_transaction_id, authorization_id,
        started_at, ended_at, meter_start_wh, meter_stop_wh)
      SELECT 100 + n, 'Alt ' || n, (SELECT id FROM authorizations WHERE citrineos_id = 3),
        timestamptz '2020-05-01T10:00:00Z', '2020-05-01T11:00:00Z', 0, 1000
      FROM generate_series(1, 60) n;
      INSERT INTO dismissals (transaction_id, reason, dismissed_by, dismissed_at)
      SELECT id, 'Testladung', (SELECT id FROM users LIMIT 1), now() FROM transactions WHERE citrineos_id = 11;
      -- On an Invoice of the first Customer, although the second has the Authorization by then.
      INSERT INTO invoices (customer_id, state, period_from, period_to, created_at,
        number, issued_on, issued_at, issued_by, jurisdiction, time_zone, currency, language,
        tax_regime, price_kind, seller, buyer, payment_term_days, due_on,
        total_gross_cents, total_vat_cents, total_net_cents, vat_breakdown, pdf, pdf_sha256)
      SELECT id, 'issued', '2026-08-01', '2026-08-31', now(), 'RE-1', '2026-09-01', now(),
        (SELECT id FROM users LIMIT 1), 'DE', 'Europe/Berlin', 'EUR', 'de', 'regularVat', 'gross', '{}',
        '{"name": "Erste"}', 14, '2026-09-15', 119, 19, 100, '[]', '', ''
      FROM customers WHERE name = 'Erste';
      INSERT INTO invoices (customer_id, period_from, period_to, created_at)
      SELECT id, '2026-08-01', '2026-08-31', now() FROM customers WHERE name = 'Zweite';
      INSERT INTO invoice_lines (invoice_id, transaction_id)
      SELECT i.id, x.id FROM invoices i JOIN transactions x
        ON x.citrineos_id = CASE i.state WHEN 'issued' THEN 9 ELSE 10 END;
      INSERT INTO charging_receipts (assignment_id, period_from, period_to, created_at)
      SELECT id, '2026-09-01', '2026-09-30', now() FROM assignments WHERE billing_mode = 'receiptOnly';
      INSERT INTO charging_receipt_lines (charging_receipt_id, transaction_id)
      SELECT r.id, x.id FROM charging_receipts r, transactions x WHERE x.citrineos_id = 14;
      COMMIT`)
    all = await api.all<Row>('transactions.list')
    for (const table of ['customers', 'authorizations', 'stations']) {
      const name = table === 'authorizations' ? 'token_value' : 'name'
      const { rows } = await t.database.pool.query(`SELECT id, ${name} AS name FROM ${table}`)
      for (const row of rows) ids[row.name] = row.id
    }
  })
  afterAll(() => t.stop())

  it('takes the bounds of a period in the time zone of the instance', async () => {
    const july = await list({ from: '2026-07-01', to: '2026-07-31' })
    expect(names(july.rows)).toEqual([
      'Ende Juli',
      'Nach dem Wechsel',
      'Vor dem Wechsel',
      'Anfang Juli',
    ])
    expect(names((await list({ from: '2027-01-01' })).rows)).toEqual(['Neujahr'])
    expect((await list({ to: '2020-12-31' })).total).toBe(60)
    expect((await list()).total).toBe(75)
  })

  it('narrows to a Customer as the list attributes them: by document, else by the day', async () => {
    const first = await list({ customerId: ids.Erste })
    expect(names(first.rows)).toEqual([
      'Auf Rechnung',
      'Vor dem Wechsel',
      'Anfang Juli',
      'Ende Juni',
    ])
    expect(first.customer).toEqual({ id: ids.Erste, name: 'Erste' })
    for (const customerId of [ids.Erste, ids.Zweite, ids.Dritte, ids.Vierte]) {
      const own = all.filter(({ customer }) => customer?.id === customerId)
      expect(own.length).toBeGreaterThan(0)
      expect((await list({ customerId })).rows).toEqual(own)
    }
  })

  it('narrows to an Authorization and a Station', async () => {
    const exempt = await list({ authorizationId: ids.ZWEI })
    expect(names(exempt.rows)).toEqual(['Ende Juli'])
    expect(exempt.authorization).toEqual({ id: ids.ZWEI, label: 'ZWEI' })
    expect(names((await list({ stationId: ids.Tor })).rows)).toEqual([
      'Nach dem Wechsel',
      'Vor dem Wechsel',
    ])
  })

  it('finds by condition exactly those the list shows in it', async () => {
    // The fixture has every one.
    expect(new Set(all.map(({ condition }) => condition))).toEqual(new Set(transactionConditions))
    for (const condition of transactionConditions) {
      expect(await api.all('transactions.list', { condition })).toEqual(
        all.filter((transaction) => transaction.condition === condition),
      )
    }
  })

  it('pages what a condition leaves, with its total', async () => {
    const input = { condition: 'unassigned', size: 25 }
    const last = await list({ ...input, page: 3 })
    expect(last).toMatchObject({ total: 61, page: 3 })
    expect(last.rows).toHaveLength(11)
    const read = [...(await list(input)).rows, ...(await list({ ...input, page: 2 })).rows]
    expect(new Set([...read, ...last.rows].map(({ id }) => id)).size).toBe(61)
    expect((await list({ ...input, from: '2026-01-01', page: 3 })).total).toBe(1)
  })

  it('counts the Unassigned and the Held outside the period, on either side', async () => {
    const outside = (input: object) => api.query('transactions.outsidePeriod', input)
    expect(await outside({ from: '2026-01-11', to: '2027-01-10' })).toEqual({
      unassigned: 60,
      held: 0,
    })
    expect(await outside({ from: '2026-07-01', to: '2026-07-31' })).toEqual({
      unassigned: 61,
      held: 1,
    })
    expect(await outside({ from: '2026-07-01', to: '2026-07-31', customerId: ids.Erste })).toEqual({
      unassigned: 0,
      held: 0,
    })
    expect(await outside({ from: '2026-07-01', to: '2026-07-31', customerId: ids.Zweite })).toEqual(
      {
        unassigned: 0,
        held: 1,
      },
    )
    // Without a period nothing lies outside it.
    expect(await outside({})).toEqual({ unassigned: 0, held: 0 })
  })

  it('leaves an old Unassigned Transaction on the Overview and in the Unassigned list', async () => {
    const { counts } = await api.query<{ counts: object }>('documents.overview')
    expect(counts).toMatchObject({ unassignedTransactions: 61, heldTransactions: 1 })
    expect(await api.query('transactions.unassigned')).toMatchObject([
      {
        authorization: { label: 'DREI', firstTransactionDay: '2020-05-01' },
        transactionCount: 61,
      },
    ])
  })
})
