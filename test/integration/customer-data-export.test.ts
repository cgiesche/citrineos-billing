import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { smtpMailer } from '../../src/server/delivery/mailer.ts'
import { type Api, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp } from '../support/app.ts'
import type { Browser } from '../support/browser.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { type FakeSmtpServer, startFakeSmtpServer } from '../support/fake-smtp.ts'
import { fictional } from '../support/fictional-jurisdiction.ts'
import { operatorMasterData } from '../support/operator.ts'
import { entriesOf } from '../support/zip.ts'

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

type Json = Record<string, unknown>
type Export = {
  files: Map<string, Buffer>
  data: {
    exportedAt: string
    customer: Json
    assignments: Json[]
    transactions: Json[]
    invoices: Json[]
    chargingReceipts: Json[]
    deliveries: Json[]
  }
}

const from = 'billing@example.test'
const day = 24 * 60 * 60 * 1000

/**
 * Under the fictional Jurisdiction, at 0.45 per kWh and an official price of
 * 0.25 per kWh, on 20 January 2027.
 *
 * Anna Beispiel (Customer Number 10001) holds "Testkarte Blau" for November
 * and December 2026, invoiced, and the other card receipt-only: Invoices
 * RE-2027-0001 (November, 1.80) and RE-2027-0002 (December, 12.26) and
 * Charging Receipt LB-2027-0001 (December, 2.50). RE-2027-0002 was downloaded,
 * LB-2027-0001 emailed to her.
 *
 * Otto Anders (10002) holds "Testkarte Blau" from January 2027: Invoice
 * RE-2027-0003, downloaded and emailed to him.
 */
describe('the per-Customer data export', () => {
  let smtp: FakeSmtpServer
  let t: TestApp
  let browser: Browser
  let api: Api
  let anna: string
  let otto: string
  let november: string
  let december: string
  let receipt: string
  let ottosInvoice: string
  let annas: Export

  const download = (customerId: string, cookies = browser.cookies()) =>
    t.app.inject({
      method: 'GET',
      url: `/files/customers/${customerId}/customer-data.zip`,
      cookies,
    })
  const exportOf = async (customerId: string): Promise<Export> => {
    const response = await download(customerId)
    expect(response.statusCode).toBe(200)
    const files = entriesOf(response.rawPayload)
    const json = files.get('customer-data.json')
    if (!json) throw new Error('the export has no customer-data.json')
    return { files, data: JSON.parse(json.toString('utf8')) }
  }
  const storedPdf = async (path: string) =>
    (await t.app.inject({ method: 'GET', url: path, cookies: browser.cookies() })).rawPayload
  const issueInvoice = async (customerId: string, period: { from: string; to: string }) => {
    const { id } = await api.mutate<{ id: string }>('invoices.createDraft', { customerId, period })
    await api.mutate('invoices.issue', { id })
    return id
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
    smtp = await startFakeSmtpServer()
    t = await startTestApp({
      citrineos: winterCitrineos(),
      startAt: new Date('2027-01-20T08:00:00Z'),
      jurisdiction: fictional,
      mailer: smtpMailer(
        { host: smtp.host, port: smtp.port, user: undefined, password: undefined, from },
        500,
      ),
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
    const customer = async (name: string, email: string, change: Row = {}) =>
      (
        await api.mutate<{ id: string }>('customers.create', {
          kind: 'private',
          name,
          email,
          street: 'Heidestraße 17',
          postalCode: '51147',
          city: 'Köln',
          country: 'DE',
          ...change,
        })
      ).id
    anna = await customer('Anna Beispiel', 'anna@example.test', { customerReference: 'KST 12' })
    otto = await customer('Otto Anders', 'otto@example.test', { street: 'Anderswo 3' })
    const cards = await api.query<{ id: string; label: string }[]>('authorizations.list')
    const blue = cards.find((card) => card.label === 'Testkarte Blau')?.id
    await api.mutate('assignments.create', {
      customerId: anna,
      authorizationId: blue,
      validFrom: '2026-11-01',
      validTo: '2026-12-31',
    })
    const { id: assignmentId } = await api.mutate<{ id: string }>('assignments.create', {
      customerId: anna,
      authorizationId: cards.find((card) => card.label !== 'Testkarte Blau')?.id,
      validFrom: '2026-11-01',
      billingMode: 'receiptOnly',
      costBasis: { method: 'officialPrice' },
      vehicleReference: 'K-AB 1234 E',
    })
    await api.mutate('assignments.create', {
      customerId: otto,
      authorizationId: blue,
      validFrom: '2027-01-01',
    })

    november = await issueInvoice(anna, { from: '2026-11-01', to: '2026-11-30' })
    december = await issueInvoice(anna, { from: '2026-12-01', to: '2026-12-31' })
    const { ids } = await api.mutate<{ ids: string[] }>('chargingReceipts.createDrafts', {
      assignmentId,
      period: { from: '2026-12-01', to: '2026-12-31' },
    })
    receipt = ids[0] as string
    await api.mutate('chargingReceipts.issue', { id: receipt })
    ottosInvoice = await issueInvoice(otto, { from: '2027-01-01', to: '2027-01-19' })

    await storedPdf(`/files/invoices/${december}/invoice.pdf?download`)
    await api.mutate('deliveries.send', {
      kind: 'chargingReceipt',
      id: receipt,
      recipients: ['anna@example.test'],
    })
    await storedPdf(`/files/invoices/${ottosInvoice}/invoice.pdf?download`)
    await api.mutate('deliveries.send', {
      kind: 'invoice',
      id: ottosInvoice,
      recipients: ['otto@example.test'],
    })

    annas = await exportOf(anna)
  })
  afterAll(async () => {
    await t.stop()
    await smtp.stop()
  })

  it('is refused without a session, and is not there for no Customer', async () => {
    expect((await download(anna, {})).statusCode).toBe(401)
    expect((await download('7b1c2d7e-6a57-4f0e-9d1c-3a2b1c0d9e8f')).statusCode).toBe(404)
    expect((await download('anna')).statusCode).toBe(404)
  })

  it('is one ZIP download named by the Customer Number', async () => {
    const response = await download(anna)
    expect(response.headers['content-type']).toBe('application/zip')
    expect(response.headers['content-disposition']).toBe(
      'attachment; filename="customer-data_10001.zip"',
    )
    expect(response.headers['cache-control']).toBe('private, no-store')
  })

  it('holds one JSON file and the original PDF of every document issued to the Customer', async () => {
    expect([...annas.files.keys()]).toEqual([
      'customer-data.json',
      'invoices/RE-2027-0001.pdf',
      'invoices/RE-2027-0002.pdf',
      'charging-receipts/LB-2027-0001.pdf',
    ])
    expect(annas.files.get('invoices/RE-2027-0001.pdf')).toEqual(
      await storedPdf(`/files/invoices/${november}/invoice.pdf`),
    )
    expect(annas.files.get('invoices/RE-2027-0002.pdf')).toEqual(
      await storedPdf(`/files/invoices/${december}/invoice.pdf`),
    )
    expect(annas.files.get('charging-receipts/LB-2027-0001.pdf')).toEqual(
      await storedPdf(`/files/charging-receipts/${receipt}/charging-receipt.pdf`),
    )
  })

  it('holds the master data with the Customer Number', () => {
    expect(annas.data.exportedAt).toBe('2027-01-20T08:00:00.000Z')
    expect(annas.data.customer).toEqual({
      customerNumber: 10001,
      kind: 'private',
      name: 'Anna Beispiel',
      contactPerson: '',
      street: 'Heidestraße 17',
      postalCode: '51147',
      city: 'Köln',
      country: 'DE',
      email: 'anna@example.test',
      defaultBillingMode: 'invoiced',
      taxIdentifiers: [],
      customerReference: 'KST 12',
      documentLanguage: 'de',
      createdAt: '2027-01-20T08:00:00.000Z',
      archivedAt: null,
    })
  })

  it('holds the Assignments, each with its Authorization', () => {
    expect(annas.data.assignments).toEqual([
      {
        authorization: {
          label: 'Testkarte Blau',
          tokenValue: expect.any(String),
          tokenType: expect.any(String),
        },
        billingMode: 'invoiced',
        validFrom: '2026-11-01',
        validTo: '2026-12-31',
        tariff: null,
        costBasisMethod: null,
        costBasisChanges: [],
        householdPrices: [],
        vehicleReference: '',
        employerName: '',
        employerAddress: '',
      },
      {
        authorization: {
          label: expect.any(String),
          tokenValue: expect.any(String),
          tokenType: expect.any(String),
        },
        billingMode: 'receiptOnly',
        validFrom: '2026-11-01',
        validTo: null,
        tariff: null,
        costBasisMethod: 'officialPrice',
        costBasisChanges: [],
        householdPrices: [],
        vehicleReference: 'K-AB 1234 E',
        employerName: '',
        employerAddress: '',
      },
    ])
  })

  it('holds the Transactions attributed to the Customer, the earliest first', () => {
    expect(annas.data.transactions.map((transaction) => transaction.transactionIdentifier)).toEqual(
      ['69', '80', '1', '70'],
    )
    expect(annas.data.transactions[0]).toEqual({
      transactionIdentifier: '69',
      startedAt: '2026-11-10T10:00:00.000Z',
      endedAt: '2026-11-10T12:00:00.000Z',
      stationName: expect.any(String),
      authorization: { label: 'Testkarte Blau', tokenValue: expect.any(String) },
      rawToken: null,
      meterStartWh: 1_400_000,
      meterStopWh: 1_404_000,
      quantityWh: 4_000,
      condition: 'onIssuedDocument',
      dismissal: null,
    })
  })

  it('holds the documents, each with the file of its PDF and its Transactions', () => {
    expect(annas.data.invoices).toMatchObject([
      {
        number: 'RE-2027-0001',
        kind: 'invoice',
        state: 'issued',
        billingPeriod: { from: '2026-11-01', to: '2026-11-30' },
        issuedOn: '2027-01-20',
        totalGrossCents: 180,
        buyer: { customerNumber: 10001, name: 'Anna Beispiel', customerReference: 'KST 12' },
        paidOn: null,
        cancelsNumber: null,
        cancelledByNumber: null,
        pdfFile: 'invoices/RE-2027-0001.pdf',
        transactionIdentifiers: ['69'],
      },
      {
        number: 'RE-2027-0002',
        totalGrossCents: 1226,
        pdfFile: 'invoices/RE-2027-0002.pdf',
        transactionIdentifiers: ['1', '70'],
      },
    ])
    expect(annas.data.chargingReceipts).toMatchObject([
      {
        number: 'LB-2027-0001',
        state: 'issued',
        receiptPeriod: { from: '2026-12-01', to: '2026-12-31' },
        issuedOn: '2027-01-20',
        totalCents: 250,
        recipient: { customerNumber: 10001, name: 'Anna Beispiel' },
        vehicleReference: 'K-AB 1234 E',
        costBasisMethod: 'officialPrice',
        withdrawnAt: null,
        withdrawalReason: null,
        replacesNumber: null,
        replacedByNumber: null,
        pdfFile: 'charging-receipts/LB-2027-0001.pdf',
        transactionIdentifiers: ['80'],
      },
    ])
  })

  it('holds the Deliveries of the documents, in the order they were recorded', () => {
    expect(annas.data.deliveries).toEqual([
      {
        documentNumber: 'RE-2027-0002',
        documentType: 'invoice',
        channel: 'download',
        attemptedAt: '2027-01-20T08:00:00.000Z',
        recipients: null,
        bcc: null,
        outcome: null,
        serverResponse: null,
        messageId: null,
      },
      {
        documentNumber: 'LB-2027-0001',
        documentType: 'chargingReceipt',
        channel: 'email',
        attemptedAt: '2027-01-20T08:00:00.000Z',
        recipients: ['anna@example.test'],
        bcc: null,
        outcome: 'accepted',
        serverResponse: expect.any(String),
        messageId: expect.any(String),
      },
    ])
  })

  it('holds nothing of another Customer, and names no User', async () => {
    const json = annas.files.get('customer-data.json')?.toString('utf8') ?? ''
    for (const foreign of ['Otto', 'Anders', 'RE-2027-0003', '"71"', 'Mustermann']) {
      expect(json).not.toContain(foreign)
    }
    expect(json).not.toContain(otto)

    const ottos = await exportOf(otto)
    expect([...ottos.files.keys()]).toEqual(['customer-data.json', 'invoices/RE-2027-0003.pdf'])
    expect(ottos.data.customer).toMatchObject({ customerNumber: 10002, name: 'Otto Anders' })
    expect(ottos.data.transactions.map((each) => each.transactionIdentifier)).toEqual(['71'])
    expect(ottos.data.chargingReceipts).toEqual([])
    expect(ottos.data.deliveries).toMatchObject([
      { documentNumber: 'RE-2027-0003', channel: 'download' },
      { documentNumber: 'RE-2027-0003', channel: 'email', recipients: ['otto@example.test'] },
    ])
  })

  it('holds a Cancellation Invoice with the Invoice it cancels, and a Draft without a PDF', async () => {
    await api.mutate('invoices.cancel', { id: ottosInvoice, reason: 'Falscher Zeitraum' })
    await api.mutate('invoices.createDraft', {
      customerId: otto,
      period: { from: '2027-01-01', to: '2027-01-19' },
    })
    const ottos = await exportOf(otto)
    expect([...ottos.files.keys()]).toEqual([
      'customer-data.json',
      'invoices/RE-2027-0003.pdf',
      'invoices/RE-2027-0004.pdf',
    ])
    expect(ottos.data.invoices).toMatchObject([
      { number: 'RE-2027-0003', kind: 'invoice', cancelledByNumber: 'RE-2027-0004' },
      {
        number: 'RE-2027-0004',
        kind: 'cancellationInvoice',
        cancelsNumber: 'RE-2027-0003',
        pdfFile: 'invoices/RE-2027-0004.pdf',
      },
      { number: null, kind: 'invoice', state: 'draft', pdfFile: null },
    ])
  })

  it('records nothing: the database holds what it held before', async () => {
    const before = await rowCounts()
    await exportOf(anna)
    await exportOf(otto)
    expect(await rowCounts()).toEqual(before)
  })

  it('works for an Archived Customer', async () => {
    t.advanceClock(day)
    await browser.get('/auth/login')
    await api.mutate('customers.archive', { id: anna })
    const archived = await exportOf(anna)
    expect(archived.data.customer).toMatchObject({
      customerNumber: 10001,
      name: 'Anna Beispiel',
      archivedAt: '2027-01-21T08:00:00.000Z',
    })
    expect([...archived.files.keys()]).toEqual([...annas.files.keys()])
    expect(archived.data.assignments).toHaveLength(2)
    expect(archived.data.transactions).toEqual(annas.data.transactions)
    expect(archived.data.invoices).toEqual(annas.data.invoices)
    expect(archived.data.chargingReceipts).toEqual(annas.data.chargingReceipts)
    expect(archived.data.deliveries).toEqual(annas.data.deliveries)
  })
})
