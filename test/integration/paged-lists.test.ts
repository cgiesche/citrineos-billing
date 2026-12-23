import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Api, apiOf } from '../support/api.ts'
import { startTestApp, type TestApp } from '../support/app.ts'

type Listed = { id: string; name: string; label: string; number: string | null }
type Page = { rows: Listed[]; total: number; page: number; size: number }

/**
 * Written straight into the database: 60 active Customers and one archived, 60
 * Authorizations of which 30 have the same Label, and 130 Invoices issued in
 * the same moment, 70 of them to the first Customer under an earlier name.
 */
describe('the long lists', () => {
  let t: TestApp
  let api: Api
  let first: string

  const page = (procedure: string, input?: Record<string, unknown>) =>
    api.query<Page>(procedure, input)
  /** Every page of a list, read one after another. */
  const pages = async (procedure: string, input: Record<string, unknown> = {}) => {
    const { total } = await page(procedure, input)
    const read: Listed[] = []
    for (let at = 1; read.length < total; at += 1) {
      const { rows } = await page(procedure, { ...input, page: at })
      if (rows.length === 0) break
      read.push(...rows)
    }
    return { read, total }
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
    const run = (sql: string) => t.database.pool.query(sql)
    await run(`INSERT INTO customers (kind, name, city, created_at)
      SELECT 'private', 'Kunde ' || lpad(n::text, 3, '0'), 'Köln', now() FROM generate_series(1, 60) n`)
    await run(`INSERT INTO customers (kind, name, created_at, archived_at)
      VALUES ('private', 'Archivierte 100% Kundin', now(), now())`)
    await run(`INSERT INTO authorizations (citrineos_id, token_value, citrineos_name)
      SELECT n, 'TOKEN' || lpad(n::text, 3, '0'),
        CASE WHEN n <= 30 THEN 'Gleiche Karte' WHEN n = 31 THEN 'Ärmelkarte' WHEN n = 32 THEN 'zebra' END
      FROM generate_series(1, 60) n`)
    // 1 to 10 assigned today, 11 to 15 exempt today; 16 was assigned until yesterday.
    await run(`INSERT INTO assignments (authorization_id, customer_id, billing_mode, valid_from, valid_to)
      SELECT a.id, (SELECT id FROM customers ORDER BY customer_number LIMIT 1), 'invoiced', '2026-01-01',
        CASE WHEN a.citrineos_id = 16 THEN date '2027-02-28' WHEN a.citrineos_id = 1 THEN date '2027-03-01' END
      FROM authorizations a WHERE a.citrineos_id <= 10 OR a.citrineos_id = 16`)
    await run(`INSERT INTO exemptions (authorization_id, valid_from)
      SELECT id, '2027-03-01' FROM authorizations WHERE citrineos_id BETWEEN 11 AND 15`)
    // All issued in one moment; 1 to 70 of the first Customer, of which 1 to 10 are paid. The
    // triggers, which want an Issue with lines, are left out: a list reads none of that.
    await run(`BEGIN;
      SET LOCAL session_replication_role = replica;
      INSERT INTO invoices (customer_id, state, period_from, period_to, created_at, paid_on,
        number, issued_on, issued_at, issued_by, jurisdiction, time_zone, currency, language,
        tax_regime, price_kind, seller, buyer, payment_term_days, due_on,
        total_gross_cents, total_vat_cents, total_net_cents, vat_breakdown, pdf, pdf_sha256)
      SELECT (SELECT id FROM customers ORDER BY customer_number LIMIT 1 OFFSET CASE WHEN n <= 70 THEN 0 ELSE 1 END),
        'issued', '2027-01-01', '2027-01-31', '2027-02-01T08:00:00Z',
        CASE WHEN n <= 10 THEN date '2027-02-10' END,
        'RE-2027-' || lpad(n::text, 4, '0'), '2027-02-01', '2027-02-01T08:00:00Z',
        (SELECT id FROM users LIMIT 1), 'DE', 'Europe/Berlin', 'EUR', 'de', 'regularVat', 'gross', '{}',
        jsonb_build_object('name', CASE WHEN n <= 70 THEN 'Früherer Name' ELSE 'Kunde 002' END),
        14, '2027-02-15', 119, 19, 100, '[]', '', ''
      FROM generate_series(1, 130) n;
      COMMIT`)
    first = (await page('customers.list')).rows[0]?.id as string
  })
  afterAll(() => t.stop())

  it('come in pages of 25 with the total, or of 50 and 100 on request', async () => {
    const one = await page('customers.list')
    expect(one).toMatchObject({ total: 60, page: 1, size: 25 })
    expect(one.rows).toHaveLength(25)
    expect((await page('customers.list', { page: 3 })).rows).toHaveLength(10)
    expect((await page('customers.list', { size: 50 })).rows).toHaveLength(50)
    expect((await page('customers.list', { size: 100 })).rows).toHaveLength(60)
    await expect(page('customers.list', { size: 1000 })).rejects.toThrow()
    await expect(page('customers.list', { page: 0 })).rejects.toThrow()
  })

  it('answer a page beyond the end with the last one', async () => {
    const last = await page('customers.list', { page: 99 })
    expect(last).toMatchObject({ page: 3, total: 60 })
    expect(last.rows).toHaveLength(10)
    expect(await page('customers.list', { page: 99, search: 'niemand' })).toEqual({
      rows: [],
      total: 0,
      page: 1,
      size: 25,
    })
  })

  it('search the Customers of all pages, taking the text literally', async () => {
    expect((await page('customers.list', { search: 'kunde 05' })).total).toBe(10)
    expect((await page('customers.list', { search: '%' })).total).toBe(0)
    expect((await page('customers.list', { search: '100%', archived: true })).total).toBe(1)
  })

  it('hold every Authorization once, also where Labels are the same', async () => {
    const { read, total } = await pages('authorizations.list')
    expect(total).toBe(60)
    expect(new Set(read.map(({ id }) => id)).size).toBe(60)
    const labels = read.map(({ label }) => label)
    // As a reader expects it: the umlaut beside its vowel, whatever the case.
    expect(labels[0]).toBe('Ärmelkarte')
    expect(labels[1]).toBe('Gleiche Karte')
    expect(labels.at(-1)).toBe('zebra')
  })

  it('search and filter the Authorizations by what holds today', async () => {
    const total = async (input: Record<string, unknown>) =>
      (await page('authorizations.list', input)).total
    expect(await total({ filter: 'assigned' })).toBe(10)
    expect(await total({ filter: 'exempt' })).toBe(5)
    expect(await total({ filter: 'neither' })).toBe(45)
    expect(await total({ search: 'gleiche' })).toBe(30)
    expect(await total({ search: 'token06' })).toBe(1)
    expect(await total({ search: 'gleiche', filter: 'neither' })).toBe(15)
  })

  it('hold every document once, also where many were issued in the same moment', async () => {
    const { read, total } = await pages('documents.list')
    expect(total).toBe(130)
    expect(new Set(read.map(({ id }) => id)).size).toBe(130)
    // The later number first, page after page.
    const numbers = read.map(({ number }) => number)
    expect(numbers).toEqual([...numbers].sort().reverse())
    expect((await pages('documents.list')).read).toEqual(read)
  })

  it('narrow the documents down by payment, Customer, search and day of Issue', async () => {
    const total = async (input: Record<string, unknown>) =>
      (await page('documents.list', input)).total
    expect(await total({ filter: 'open' })).toBe(120)
    expect(await total({ filter: 'chargingReceipts' })).toBe(0)
    expect(await total({ customerId: first })).toBe(70)
    expect(await total({ customerId: first, filter: 'open' })).toBe(60)
    expect(await total({ search: 're-2027-012' })).toBe(10)
    expect(await total({ search: '10001' })).toBe(70)
    // On the page of a Customer only the number tells its documents apart.
    expect(await total({ customerId: first, search: '10001' })).toBe(0)
    expect(await total({ customerId: first, search: '0001' })).toBe(1)
    // By the name on the document, not the one the Customer has now.
    expect(await total({ search: 'früherer name' })).toBe(70)
    expect(await total({ search: 'kunde 001' })).toBe(0)
    expect(await total({ issuedFrom: '2027-02-01', issuedTo: '2027-02-01' })).toBe(130)
    expect(await total({ issuedFrom: '2027-02-02' })).toBe(0)
    expect(await total({ issuedTo: '2027-01-31' })).toBe(0)
  })

  it('leave the figures of a Customer and of the Overview counting everything', async () => {
    const { keyFigures } = await api.query<{ keyFigures: unknown }>('customers.get', { id: first })
    expect(keyFigures).toMatchObject({
      openInvoices: 60,
      overdueInvoices: 60,
      openCents: 60 * 119,
      lastDocument: { type: 'invoice', number: 'RE-2027-0070', issuedOn: '2027-02-01' },
    })
    const { counts, recentlyIssued } = await api.query<{
      counts: { openInvoices: number }
      recentlyIssued: Listed[]
    }>('documents.overview')
    expect(counts.openInvoices).toBe(120)
    expect(recentlyIssued.map(({ number }) => number)).toEqual([
      'RE-2027-0130',
      'RE-2027-0129',
      'RE-2027-0128',
      'RE-2027-0127',
      'RE-2027-0126',
    ])
  })

  it('page Invoices, Charging Receipts and Drafts of a Customer as one list', async () => {
    // A receipt-only Assignment with 40 receipts issued in the same moment as the Invoices, and 5 Drafts.
    await t.database.pool.query(`BEGIN;
      SET LOCAL session_replication_role = replica;
      INSERT INTO assignments (authorization_id, customer_id, billing_mode, cost_basis_method, vehicle_reference, valid_from)
      SELECT id, '${first}', 'receiptOnly', 'quantityOnly', 'K-XX 1', '2026-01-01'
      FROM authorizations WHERE citrineos_id = 17;
      INSERT INTO charging_receipts (assignment_id, state, period_from, period_to, created_at,
        number, issued_on, issued_at, issued_by, jurisdiction, time_zone, currency, language,
        issuer, customer, vehicle_reference, employer_name, employer_address, cost_basis, stations,
        overrides_used, pdf, pdf_sha256)
      SELECT (SELECT id FROM assignments WHERE billing_mode = 'receiptOnly'), 'issued', '2027-01-01', '2027-01-31', '2027-02-01T08:00:00Z',
        'LB-2027-' || lpad(n::text, 4, '0'), '2027-02-01', '2027-02-01T08:00:00Z',
        (SELECT id FROM users LIMIT 1), 'DE', 'Europe/Berlin', 'EUR', 'de', '{}',
        jsonb_build_object('name', 'Früherer Name'), 'K-XX 1', '', '', '{}', '[]', '[]', '', ''
      FROM generate_series(1, 40) n;
      INSERT INTO charging_receipts (assignment_id, period_from, period_to, created_at)
      SELECT (SELECT id FROM assignments WHERE billing_mode = 'receiptOnly'), '2027-02-01', '2027-02-28', '2027-03-01T08:00:00Z'
      FROM generate_series(1, 5);
      COMMIT`)
    const all = await pages('documents.list')
    expect(all.total).toBe(170)
    expect(new Set(all.read.map(({ id }) => id)).size).toBe(170)
    const ofCustomer = await pages('documents.list', { customerId: first, withDrafts: true })
    expect(ofCustomer.total).toBe(115)
    expect(new Set(ofCustomer.read.map(({ id }) => id)).size).toBe(115)
    expect(ofCustomer.read.slice(0, 6).map(({ number }) => number === null)).toEqual([
      ...Array(5).fill(true),
      false,
    ])
  })
})
