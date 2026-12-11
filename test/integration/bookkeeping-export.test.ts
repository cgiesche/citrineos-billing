import { createHash } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp } from '../support/app.ts'
import type { Browser } from '../support/browser.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { fictional } from '../support/fictional-jurisdiction.ts'
import { operatorMasterData } from '../support/operator.ts'
import { entriesOf, rowsOf } from '../support/zip.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

type Row = Record<string, unknown>

/**
 * The recorded CitrineOS with its OCPP 1.6 Transaction of the card named
 * "Testkarte Blau" moved to 11 December 2026 (7.250 kWh), and more of that
 * card: 10 November 2026 (4 kWh), 20 December 2026 (20 kWh) and 15 January
 * 2027 (10 kWh). The other recorded card charges 10 kWh on 5 December 2026.
 */
function winterCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Row
  recorded.startTime = '2026-12-11T03:13:16.000Z'
  recorded.endTime = '2026-12-11T04:43:16.000Z'
  tables.Transactions.splice(0, tables.Transactions.length, recorded)
  const charge = (id: number, card: 1 | 2, day: string, meterStartWh: number, wh: number) => {
    tables.Transactions.push({
      ...recorded,
      id,
      authorizationId: card,
      transactionId: String(id),
      startTime: `${day}T10:00:00.000Z`,
      endTime: `${day}T12:00:00.000Z`,
      totalKwh: wh / 1000,
      StartTransaction: { meterStart: meterStartWh },
      StopTransaction: { meterStop: meterStartWh + wh, idTokenValue: null },
    })
  }
  charge(69, 1, '2026-11-10', 1_400_000, 4_000)
  charge(70, 1, '2026-12-20', 1_507_250, 20_000)
  charge(71, 1, '2027-01-15', 1_527_250, 10_000)
  charge(80, 2, '2026-12-05', 2_000_000, 10_000)
  return citrineosAdapter(fakeHasura('2.1.0', tables).transport)
}

type Document = { id: string; number: string; pdfSha256: string }
type Export = {
  files: Map<string, Buffer>
  table: (file: string) => Record<string, string>[]
  text: (file: string) => string
}

const day = 24 * 60 * 60 * 1000
const january = { from: '2027-01-01', to: '2027-01-31' }
const february = { from: '2027-02-01', to: '2027-02-28' }
const tableFiles = [
  'invoices.csv',
  'invoice_tax_totals.csv',
  'invoice_lines.csv',
  'charging_receipts.csv',
  'charging_receipt_lines.csv',
  'purged_documents.csv',
]

/** An amount of a table in cents; an empty field is no amount. */
const cents = (amount: string) => {
  if (!/^-?\d+\.\d{2}$/.test(amount)) throw new Error(`not an amount: "${amount}"`)
  return Math.round(Number(amount) * 100)
}
const sum = (amounts: string[]) => amounts.reduce((total, amount) => total + cents(amount), 0)

/**
 * Under the fictional Jurisdiction, whose levy is 10 % in 2026 and 12.5 % in
 * 2027: Anna is invoiced at 0.45 per kWh, Emil's card is receipt-only at the
 * official price of 0.25 per kWh.
 *
 * On 20 January 2027: Invoices RE-2027-0001 (November, 1.80) and RE-2027-0002
 * (December, 12.26) and Charging Receipt LB-2027-0001 (December, 2.50).
 * On 10 February 2027: RE-2027-0001 is cancelled by RE-2027-0003,
 * RE-2027-0002 is paid, RE-2027-0004 (January, 4.50) is issued, and
 * LB-2027-0001 is withdrawn and replaced by LB-2027-0002.
 */
describe('the Bookkeeping Export', () => {
  let t: TestApp
  let browser: Browser
  let api: Api
  let november: Document
  let december: Document
  let cancellation: Document
  let ofJanuary: Document
  let receipt: Document
  let replacement: Document
  /** The export of January made on 20 January, before anything was cancelled or withdrawn. */
  let early: Export
  /** The exports made on 10 February. */
  let januaryExport: Export
  let februaryExport: Export

  const download = (query: string, cookies = browser.cookies()) =>
    t.app.inject({ method: 'GET', url: `/files/bookkeeping-export.zip${query}`, cookies })
  const exportOf = async (span: { from: string; to: string }): Promise<Export> => {
    const response = await download(`?from=${span.from}&to=${span.to}`)
    expect(response.statusCode).toBe(200)
    const files = entriesOf(response.rawPayload)
    const file = (name: string) => {
      const content = files.get(name)
      if (!content) throw new Error(`the export has no file ${name}`)
      return content
    }
    return {
      files,
      table: (name) => rowsOf(file(name)),
      text: (name) => file(name).toString('utf8'),
    }
  }
  const storedPdf = async (path: string) =>
    (await t.app.inject({ method: 'GET', url: path, cookies: browser.cookies() })).rawPayload
  const invoice = (id: string) => api.query<Document>('invoices.get', { id })
  const issueInvoice = async (customerId: string, period: { from: string; to: string }) => {
    const { id } = await api.mutate<{ id: string }>('invoices.createDraft', { customerId, period })
    await api.mutate('invoices.issue', { id })
    return invoice(id)
  }
  const issueReceipt = async (assignmentId: string) => {
    const { ids } = await api.mutate<{ ids: string[] }>('chargingReceipts.createDrafts', {
      assignmentId,
      period: { from: '2026-12-01', to: '2026-12-31' },
    })
    await api.mutate('chargingReceipts.issue', { id: ids[0] })
    return api.query<Document>('chargingReceipts.get', { id: ids[0] })
  }
  const rowCounts = async () => {
    const { rows: names } = await t.database.pool.query<{ tablename: string }>(
      "select tablename from pg_tables where schemaname = 'public' order by tablename",
    )
    const counts: Record<string, number> = {}
    for (const { tablename } of names) {
      const { rows } = await t.database.pool.query(`select count(*)::int as n from "${tablename}"`)
      counts[tablename] = rows[0].n
    }
    return counts
  }

  beforeAll(async () => {
    t = await startTestApp({
      citrineos: winterCitrineos(),
      startAt: new Date('2027-01-20T08:00:00Z'),
      jurisdiction: fictional,
    })
    t.provider.signInAs(erika)
    browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)
    await api.mutate('sync.run')
    await api.mutate(
      'operator.save',
      operatorMasterData({ taxIdentifiers: { registryNumber: 'R-4711' } }),
    )
    await api.mutate('priceVersions.create', { validFrom: '2026-11-01', energyPrice: '0.45' })
    const customer = (name: string, change: Row = {}) =>
      api.mutate<{ id: string }>('customers.create', {
        kind: 'private',
        name,
        street: 'Heidestraße 17',
        postalCode: '51147',
        city: 'Köln',
        country: 'DE',
        ...change,
      })
    const anna = (await customer('Beispiel, Anna "Anni"')).id
    const emil = (await customer('Emil Beispiel', { defaultBillingMode: 'receiptOnly' })).id
    const cards = await api.query<{ id: string; label: string }[]>('authorizations.list')
    await api.mutate('assignments.create', {
      customerId: anna,
      authorizationId: cards.find((card) => card.label === 'Testkarte Blau')?.id,
      validFrom: '2026-11-01',
    })
    const { id: assignmentId } = await api.mutate<{ id: string }>('assignments.create', {
      customerId: emil,
      authorizationId: cards.find((card) => card.label !== 'Testkarte Blau')?.id,
      validFrom: '2026-11-01',
      costBasis: { method: 'officialPrice' },
      vehicleReference: 'K-EB 1234 E',
    })

    november = await issueInvoice(anna, { from: '2026-11-01', to: '2026-11-30' })
    december = await issueInvoice(anna, { from: '2026-12-01', to: '2026-12-31' })
    receipt = await issueReceipt(assignmentId)
    early = await exportOf(january)

    // 10 February 2027: the session of January has run out.
    t.advanceClock(21 * day)
    await browser.get('/auth/login')
    await api.mutate('invoices.cancel', { id: november.id, reason: 'Falscher Kunde' })
    const all = await api.query<{ id: string; kind: string }[]>('invoices.list')
    cancellation = await invoice(all.find((each) => each.kind === 'cancellationInvoice')?.id ?? '')
    await api.mutate('invoices.markPaid', {
      id: december.id,
      paidOn: '2027-02-05',
      note: 'Überweisung, Ref. 4711',
    })
    ofJanuary = await issueInvoice(anna, january)
    await api.mutate('chargingReceipts.withdraw', { id: receipt.id, reason: 'Falsches Fahrzeug' })
    replacement = await issueReceipt(assignmentId)

    januaryExport = await exportOf(january)
    februaryExport = await exportOf(february)
  })
  afterAll(() => t.stop())

  it('is refused without a session, and for a span that is none', async () => {
    expect((await download('?from=2027-01-01&to=2027-01-31', {})).statusCode).toBe(401)
    expect((await download('?from=2027-01-31&to=2027-01-01')).statusCode).toBe(400)
    expect((await download('?from=2027-02-30&to=2027-03-01')).statusCode).toBe(400)
    expect((await download('?from=2027-01-01')).statusCode).toBe(400)
  })

  it('is one ZIP download named by its span', async () => {
    const response = await download('?from=2027-01-01&to=2027-01-31')
    expect(response.headers['content-type']).toBe('application/zip')
    expect(response.headers['content-disposition']).toBe(
      'attachment; filename="bookkeeping-export_2027-01-01_2027-01-31.zip"',
    )
    expect(response.headers['cache-control']).toBe('private, no-store')
  })

  it('holds the description, the six tables and the PDF of every document of the span', () => {
    expect([...januaryExport.files.keys()]).toEqual([
      'description.txt',
      ...tableFiles,
      'invoices/RE-2027-0001.pdf',
      'invoices/RE-2027-0002.pdf',
      'charging-receipts/LB-2027-0001.pdf',
    ])
    expect([...februaryExport.files.keys()]).toEqual([
      'description.txt',
      ...tableFiles,
      'invoices/RE-2027-0003.pdf',
      'invoices/RE-2027-0004.pdf',
      'charging-receipts/LB-2027-0002.pdf',
    ])
  })

  it('shows each document once, in the span of its own Issue', () => {
    const numbers = (of: Export, file: string) => of.table(file).map((row) => row.number)
    expect(numbers(januaryExport, 'invoices.csv')).toEqual(['RE-2027-0001', 'RE-2027-0002'])
    expect(numbers(februaryExport, 'invoices.csv')).toEqual(['RE-2027-0003', 'RE-2027-0004'])
    expect(numbers(januaryExport, 'charging_receipts.csv')).toEqual(['LB-2027-0001'])
    expect(numbers(februaryExport, 'charging_receipts.csv')).toEqual(['LB-2027-0002'])
  })

  it('still holds its tables, with their header lines, for a span in which nothing was issued', async () => {
    const empty = await exportOf({ from: '2026-01-01', to: '2026-12-31' })
    expect([...empty.files.keys()]).toEqual(['description.txt', ...tableFiles])
    for (const file of tableFiles) {
      expect(empty.table(file)).toEqual([])
      expect(empty.text(file)).toBe(`${januaryExport.text(file).split('\r\n')[0]}\r\n`)
    }
  })

  it('shows an Invoice with what it froze: number, dates, period, Customer, Tax Regime and totals', () => {
    expect(januaryExport.table('invoices.csv')[1]).toEqual({
      number: 'RE-2027-0002',
      kind: 'invoice',
      issue_date: '2027-01-20',
      billing_period_from: '2026-12-01',
      billing_period_to: '2026-12-31',
      customer_number: expect.stringMatching(/^\d+$/),
      customer_name: 'Beispiel, Anna "Anni"',
      customer_contact_person: '',
      customer_street: 'Heidestraße 17',
      customer_postal_code: '51147',
      customer_city: 'Köln',
      customer_country: 'DE',
      customer_tax_identifiers: '',
      tax_regime: 'standard',
      price_kind: 'gross',
      currency: 'XTS',
      net_total: '11.15',
      vat_total: '1.11',
      gross_total: '12.26',
      cancels_number: '',
      cancelled_by_number: '',
      payment_status: 'paid',
      paid_on: '2027-02-05',
      payment_note: 'Überweisung, Ref. 4711',
      pdf_file: 'invoices/RE-2027-0002.pdf',
    })
  })

  it('shows the payment status as of export time', () => {
    expect(early.table('invoices.csv')[1]).toMatchObject({
      number: 'RE-2027-0002',
      payment_status: 'open',
      paid_on: '',
      payment_note: '',
    })
  })

  it('has an Invoice and its Cancellation Invoice name each other by number, across spans', () => {
    expect(januaryExport.table('invoices.csv')[0]).toMatchObject({
      number: 'RE-2027-0001',
      kind: 'invoice',
      cancels_number: '',
      cancelled_by_number: 'RE-2027-0003',
      payment_status: 'cancelled',
      gross_total: '1.80',
    })
    expect(februaryExport.table('invoices.csv')[0]).toMatchObject({
      number: 'RE-2027-0003',
      kind: 'cancellationInvoice',
      issue_date: '2027-02-10',
      billing_period_from: '2026-11-01',
      cancels_number: 'RE-2027-0001',
      cancelled_by_number: '',
      payment_status: '',
      net_total: '-1.64',
      vat_total: '-0.16',
      gross_total: '-1.80',
    })
  })

  it('shows the original as cancelled only in an export made after the cancellation', () => {
    expect(early.table('invoices.csv')[0]).toMatchObject({
      number: 'RE-2027-0001',
      cancelled_by_number: '',
      payment_status: 'open',
    })
  })

  it('has one tax totals row per document and VAT rate, at the rate of the day the Transaction ended', () => {
    expect(januaryExport.table('invoice_tax_totals.csv')).toEqual([
      {
        document_number: 'RE-2027-0001',
        vat_category: 'S',
        vat_rate: '10.00',
        net: '1.64',
        vat: '0.16',
        gross: '1.80',
      },
      {
        document_number: 'RE-2027-0002',
        vat_category: 'S',
        vat_rate: '10.00',
        net: '11.15',
        vat: '1.11',
        gross: '12.26',
      },
    ])
    expect(februaryExport.table('invoice_tax_totals.csv')).toEqual([
      {
        document_number: 'RE-2027-0003',
        vat_category: 'S',
        vat_rate: '10.00',
        net: '-1.64',
        vat: '-0.16',
        gross: '-1.80',
      },
      {
        document_number: 'RE-2027-0004',
        vat_category: 'S',
        vat_rate: '12.50',
        net: '4.00',
        vat: '0.50',
        gross: '4.50',
      },
    ])
  })

  it('has one line per Transaction with its identifier, times, Station, Location, Authorization, readings, quantity, price and amount', () => {
    const lines = januaryExport.table('invoice_lines.csv')
    expect(lines.map((line) => [line.document_number, line.position, line.transaction_id])).toEqual(
      [
        ['RE-2027-0001', '1', '69'],
        ['RE-2027-0002', '1', '1'],
        ['RE-2027-0002', '2', '70'],
      ],
    )
    expect(lines[2]).toMatchObject({
      started_at: '2026-12-20T10:00:00Z',
      ended_at: '2026-12-20T12:00:00Z',
      station: 'SIM-16',
      authorization: 'Testkarte Blau',
      meter_start_wh: '1507250',
      meter_stop_wh: '1527250',
      quantity: '20.000',
      unit: 'KWH',
      unit_price: '0.4500',
      flat_fee: '0.00',
      vat_category: 'S',
      vat_rate: '10.00',
      amount: '9.00',
    })
    // The Location is the one CitrineOS held for the Station of the recording.
    expect(lines[2]?.location_name).not.toBe('')
    expect(Object.keys(lines[2] ?? {})).toEqual(
      expect.arrayContaining([
        'location_street',
        'location_postal_code',
        'location_city',
        'location_country',
      ]),
    )
    // The lines of a Cancellation Invoice repeat the original with negated amounts.
    expect(februaryExport.table('invoice_lines.csv')[0]).toMatchObject({
      document_number: 'RE-2027-0003',
      transaction_id: '69',
      quantity: '4.000',
      unit_price: '0.4500',
      amount: '-1.80',
    })
  })

  it('has lines, tax totals and documents that agree in their sums', () => {
    for (const of of [early, januaryExport, februaryExport]) {
      const taxTotals = of.table('invoice_tax_totals.csv')
      const lines = of.table('invoice_lines.csv')
      const documents = of.table('invoices.csv')
      expect(documents.length).toBeGreaterThan(0)
      for (const document of documents) {
        const own = <R extends Record<string, string>>(rows: R[]) =>
          rows.filter((row) => row.document_number === document.number)
        expect(sum(own(taxTotals).map((row) => row.net as string))).toBe(
          cents(document.net_total as string),
        )
        expect(sum(own(taxTotals).map((row) => row.vat as string))).toBe(
          cents(document.vat_total as string),
        )
        expect(sum(own(taxTotals).map((row) => row.gross as string))).toBe(
          cents(document.gross_total as string),
        )
        expect(document.price_kind).toBe('gross')
        expect(sum(own(lines).map((row) => row.amount as string))).toBe(
          cents(document.gross_total as string),
        )
        expect(cents(document.net_total as string) + cents(document.vat_total as string)).toBe(
          cents(document.gross_total as string),
        )
      }
      // No row of a document that is not in the documents table.
      const numbers = new Set(documents.map((document) => document.number))
      for (const row of [...taxTotals, ...lines])
        expect(numbers.has(row.document_number)).toBe(true)

      const receipts = of.table('charging_receipts.csv')
      const receiptLines = of.table('charging_receipt_lines.csv')
      expect(receipts.length).toBeGreaterThan(0)
      for (const each of receipts) {
        const own = receiptLines.filter((row) => row.document_number === each.number)
        expect(sum(own.map((row) => row.amount as string))).toBe(cents(each.total as string))
      }
    }
  })

  it('shows a Charging Receipt with what it froze, and a withdrawn one marked as of export time', () => {
    expect(early.table('charging_receipts.csv')).toEqual([
      {
        number: 'LB-2027-0001',
        issue_date: '2027-01-20',
        receipt_period_from: '2026-12-01',
        receipt_period_to: '2026-12-31',
        customer_number: expect.stringMatching(/^\d+$/),
        customer_name: 'Emil Beispiel',
        customer_contact_person: '',
        customer_street: 'Heidestraße 17',
        customer_postal_code: '51147',
        customer_city: 'Köln',
        customer_country: 'DE',
        vehicle_reference: 'K-EB 1234 E',
        employer_name: '',
        employer_address: '',
        cost_basis_method: 'officialPrice',
        currency: 'XTS',
        total: '2.50',
        withdrawn: 'false',
        withdrawn_at: '',
        replaces_number: '',
        replaced_by_number: '',
        pdf_file: 'charging-receipts/LB-2027-0001.pdf',
      },
    ])
    expect(januaryExport.table('charging_receipts.csv')[0]).toMatchObject({
      number: 'LB-2027-0001',
      total: '2.50',
      withdrawn: 'true',
      withdrawn_at: '2027-02-10T08:00:00Z',
      replaced_by_number: 'LB-2027-0002',
    })
    expect(februaryExport.table('charging_receipts.csv')[0]).toMatchObject({
      number: 'LB-2027-0002',
      withdrawn: 'false',
      replaces_number: 'LB-2027-0001',
    })
  })

  it('keeps the lines of a withdrawn Charging Receipt', () => {
    expect(januaryExport.table('charging_receipt_lines.csv')).toEqual([
      {
        document_number: 'LB-2027-0001',
        position: '1',
        transaction_id: '80',
        started_at: '2026-12-05T10:00:00Z',
        ended_at: '2026-12-05T12:00:00Z',
        station: 'SIM-16',
        authorization: expect.stringMatching(/.+/),
        meter_start_wh: '2000000',
        meter_stop_wh: '2010000',
        quantity: '10.000',
        unit: 'KWH',
        unit_price: '0.2500',
        amount: '2.50',
      },
    ])
  })

  it('carries the Customer Number of each Customer on every document row', async () => {
    const customers = await api.query<{ name: string; customerNumber: number }[]>('customers.list')
    const numberOf = (name: string) =>
      String(customers.find((customer) => customer.name === name)?.customerNumber)
    for (const row of [
      ...januaryExport.table('invoices.csv'),
      ...februaryExport.table('invoices.csv'),
    ]) {
      expect(row.customer_number).toBe(numberOf('Beispiel, Anna "Anni"'))
    }
    for (const row of [
      ...januaryExport.table('charging_receipts.csv'),
      ...februaryExport.table('charging_receipts.csv'),
    ]) {
      expect(row.customer_number).toBe(numberOf('Emil Beispiel'))
    }
  })

  it('holds the stored original PDF of every document, byte for byte, where its row says', async () => {
    const originals: [Export, string, Document, string][] = [
      [januaryExport, 'invoices.csv', november, `/files/invoices/${november.id}/invoice.pdf`],
      [januaryExport, 'invoices.csv', december, `/files/invoices/${december.id}/invoice.pdf`],
      [
        februaryExport,
        'invoices.csv',
        cancellation,
        `/files/invoices/${cancellation.id}/invoice.pdf`,
      ],
      [februaryExport, 'invoices.csv', ofJanuary, `/files/invoices/${ofJanuary.id}/invoice.pdf`],
      [
        januaryExport,
        'charging_receipts.csv',
        receipt,
        `/files/charging-receipts/${receipt.id}/charging-receipt.pdf`,
      ],
      [
        februaryExport,
        'charging_receipts.csv',
        replacement,
        `/files/charging-receipts/${replacement.id}/charging-receipt.pdf`,
      ],
    ]
    for (const [of, table, document, path] of originals) {
      const row = of.table(table).find((each) => each.number === document.number)
      const exported = of.files.get(row?.pdf_file ?? '')
      expect(exported, document.number).toBeDefined()
      expect(
        createHash('sha256')
          .update(exported as Buffer)
          .digest('hex'),
      ).toBe(document.pdfSha256)
      expect((exported as Buffer).equals(await storedPdf(path))).toBe(true)
    }
  })

  it('describes every table and every column in German and English, and says when it was created', () => {
    const description = februaryExport.text('description.txt')
    const [german, english] = description.split('ENGLISH') as [string, string]
    expect(german).toContain('Erstellt am 2027-02-10T08:00:00Z')
    expect(english).toContain('Created at 2027-02-10T08:00:00Z')
    expect(german).toContain('von 2027-02-01 bis 2027-02-28')
    expect(english).toContain('from 2027-02-01 to 2027-02-28')
    for (const file of tableFiles) {
      const columns = (februaryExport.text(file).split('\r\n')[0] as string).split(',')
      for (const language of [german, english]) {
        const section = language.slice(language.indexOf(`\r\n${file}\r\n`)).split('\r\n\r\n')[0]
        expect(language).toContain(`\r\n${file}\r\n`)
        const described = [...(section ?? '').matchAll(/^ {2}([a-z_]+): \S/gm)].map(
          ([, name]) => name,
        )
        expect(described, file).toEqual(columns)
      }
    }
  })

  it('writes English column names, ISO dates and a decimal point, with commas between fields', () => {
    for (const of of [januaryExport, februaryExport]) {
      for (const file of tableFiles) {
        expect(of.text(file).split('\r\n')[0]).toMatch(/^[a-z_]+(,[a-z_]+)+$/)
        for (const row of of.table(file)) {
          for (const [column, value] of Object.entries(row)) {
            if (value === '') continue
            if (/(_date|_from|_to|_on)$/.test(column)) expect(value).toMatch(/^\d{4}-\d{2}-\d{2}$/)
            if (column.endsWith('_at'))
              expect(value).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/)
            if (/^(net|vat|gross|amount|total|flat_fee)$|_total$/.test(column)) {
              expect(value).toMatch(/^-?\d+\.\d{2}$/)
            }
          }
        }
      }
    }
    // A name with a comma and quotes is one quoted field.
    expect(januaryExport.text('invoices.csv')).toContain(',"Beispiel, Anna ""Anni""",')
  })

  it('exports no internal database id and names no User', async () => {
    const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i
    for (const of of [januaryExport, februaryExport]) {
      for (const file of ['description.txt', ...tableFiles]) {
        expect(of.text(file)).not.toMatch(uuid)
        expect(of.text(file)).not.toContain('Erika')
        expect(of.text(file)).not.toContain(erika.email)
        // Neither the reason of a cancellation nor that of a Withdrawal.
        expect(of.text(file)).not.toContain('Falsch')
      }
    }
  })

  it('leaves no record: the database holds what it held before', async () => {
    const before = await rowCounts()
    const { rows: documentsBefore } = await t.database.pool.query(
      'select id, xmin::text from invoices union all select id, xmin::text from charging_receipts order by 1',
    )
    await exportOf(january)
    await exportOf({ from: '2026-01-01', to: '2027-12-31' })
    expect(await rowCounts()).toEqual(before)
    const { rows: documentsAfter } = await t.database.pool.query(
      'select id, xmin::text from invoices union all select id, xmin::text from charging_receipts order by 1',
    )
    expect(documentsAfter).toEqual(documentsBefore)
  })
})
