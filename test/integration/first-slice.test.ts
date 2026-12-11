import { createHash } from 'node:crypto'
import { extractText } from 'unpdf'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayOf } from '../../src/server/billing/rules.ts'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { refusalToStart } from '../../src/server/instance.ts'
import { type Api, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp, timeZone } from '../support/app.ts'
import type { Browser } from '../support/browser.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { operatorMasterData } from '../support/operator.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

type Row = Record<string, unknown>

/**
 * The recorded CitrineOS, plus a second finished OCPP 1.6 Transaction of the
 * same Authorization one day after the recorded one, added by `chargeAgain`.
 */
function testCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Row & {
    startTime: string
    endTime: string
  }
  const dayLater = (time: string) =>
    new Date(new Date(time).getTime() + 24 * 60 * 60 * 1000).toISOString()
  return {
    reader: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
    /** The start day of the recorded Transaction; it changes with every capture. */
    startDay: dayOf(new Date(recorded.startTime), timeZone),
    nextDay: dayOf(new Date(dayLater(recorded.startTime)), timeZone),
    chargeAgain() {
      tables.Transactions.push({
        ...recorded,
        id: 70,
        transactionId: '70',
        startTime: dayLater(recorded.startTime),
        endTime: dayLater(recorded.endTime),
        totalKwh: 20,
        StartTransaction: { meterStart: 1_507_250 },
        StopTransaction: { meterStop: 1_527_250, idTokenValue: null },
      })
    },
  }
}

const month = (day: string) => {
  const [year, monthOfYear] = day.split('-').map(Number) as [number, number]
  const last = new Date(Date.UTC(year, monthOfYear, 0)).getUTCDate()
  return { from: `${day.slice(0, 7)}-01`, to: `${day.slice(0, 7)}-${last}` }
}

async function textOf(pdf: Buffer) {
  const { text } = await extractText(new Uint8Array(pdf), { mergePages: true })
  return text.replace(/\s+/g, ' ')
}

type DefaultTariff = {
  id: string
  priceKind: string
  priceVersions: { id: string; validFrom: string; energyPrice: string }[]
}

/** The default Tariff with its Price Versions. */
async function defaultTariff(api: Api): Promise<DefaultTariff> {
  const tariffs = await api.query<{ id: string; isDefault: boolean }[]>('tariffs.list')
  return api.query<DefaultTariff>('tariffs.get', {
    id: tariffs.find((tariff) => tariff.isDefault)?.id,
  })
}

type Customer = { id: string; customerNumber: number; name: string }
type Authorization = { id: string; label: string; tokenValue: string; firstTransactionDay: string }
type Invoice = {
  id: string
  state: 'draft' | 'issued'
  number: string | null
  issuedOn: string | null
  issuedBy: string | null
  issuedAt: string | null
  pdfSha256: string | null
  customer: { name: string; customerNumber: number }
  operator: { name: string }
  lines: {
    label: string
    stationName: string
    meterStartWh: number
    meterStopWh: number
    quantity: string | null
    unitPrice: string | null
    amountCents: number | null
  }[]
  totals: { grossCents: number; vatCents: number; netCents: number }
  issueBlockedBy: string[]
}

describe('from copied Transactions to an issued Invoice', () => {
  const citrineos = testCitrineos()
  let t: TestApp
  let browser: Browser
  let api: Api
  let customer: Customer
  let card: Authorization
  let draft: Invoice

  const pdf = async (path: string) => {
    const response = await t.app.inject({ method: 'GET', url: path, cookies: browser.cookies() })
    return {
      status: response.statusCode,
      type: response.headers['content-type'],
      body: response.rawPayload,
    }
  }

  beforeAll(async () => {
    t = await startTestApp({ citrineos: citrineos.reader })
    t.provider.signInAs(erika)
    browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)
  })
  afterAll(() => t.stop())

  it('copies every finished Transaction, the Authorizations and the Stations by a sync', async () => {
    expect(await api.mutate('sync.run')).toEqual({
      transactions: 3,
      authorizations: 2,
      stations: 2,
    })

    const copies = await api.query<Row[]>('transactions.list')
    expect(copies.map((copy) => copy.citrineosTransactionId).sort()).toEqual([
      '1',
      '3f1c2a50-0000-4000-8000-000000000001',
      '3f1c2a50-0000-4000-8000-000000000002',
    ])
    expect(copies.find((copy) => copy.citrineosTransactionId === '1')).toMatchObject({
      stationName: 'SIM-16',
      label: 'Testkarte Blau',
      meterStartWh: 1_500_000,
      meterStopWh: 1_507_250,
      quantity: '7.250',
    })
  })

  it('copies nothing twice when syncing again', async () => {
    expect(await api.mutate('sync.run')).toEqual({
      transactions: 0,
      authorizations: 2,
      stations: 2,
    })

    expect(await api.query<Row[]>('transactions.list')).toHaveLength(3)
    expect(await api.query<Row[]>('authorizations.list')).toHaveLength(2)
  })

  it('gives a new Customer the Customer Number 10001 and the next one 10002', async () => {
    customer = await api.mutate<Customer>('customers.create', {
      kind: 'private',
      name: 'Erika Mustermann',
      street: '',
      postalCode: '',
      city: '',
      country: 'DE',
    })
    const second = await api.mutate<Customer>('customers.create', {
      kind: 'business',
      name: 'Beispiel GmbH',
      street: 'Am Markt 3',
      postalCode: '20095',
      city: 'Hamburg',
      country: 'DE',
    })

    expect(customer.customerNumber).toBe(10001)
    expect(second.customerNumber).toBe(10002)
    expect(await api.query<Customer[]>('customers.list')).toMatchObject([
      { customerNumber: 10001, name: 'Erika Mustermann' },
      { customerNumber: 10002, name: 'Beispiel GmbH' },
    ])
  })

  it('shows the CitrineOS name as Label where there is one, otherwise the token value', async () => {
    const authorizations = await api.query<Authorization[]>('authorizations.list')

    expect(authorizations.map(({ label, tokenValue }) => ({ label, tokenValue }))).toEqual([
      { label: '04F6E5D4C3B2A1', tokenValue: '04F6E5D4C3B2A1' },
      { label: 'Testkarte Blau', tokenValue: '04A1B2C3D4E5F6' },
    ])
    card = authorizations.find((a) => a.label === 'Testkarte Blau') as Authorization
    expect(card.firstTransactionDay).toBe(citrineos.startDay)
  })

  it('assigns an Authorization to a Customer from the day of its first Transaction by default', async () => {
    await api.mutate('assignments.create', { customerId: customer.id, authorizationId: card.id })

    const detail = await api.query<{ assignments: Row[] }>('customers.get', { id: customer.id })
    expect(detail.assignments).toMatchObject([
      {
        authorization: { label: 'Testkarte Blau', tokenValue: '04A1B2C3D4E5F6' },
        validFrom: citrineos.startDay,
        validTo: null,
      },
    ])
  })

  it('refuses a Draft while the Transactions have no Price Version', async () => {
    await expect(
      api.mutate('invoices.createDraft', {
        customerId: customer.id,
        period: month(citrineos.startDay),
      }),
    ).rejects.toThrow('noTransactionsForDraft')
  })

  it('holds a Price Version with an energy price of up to 4 decimals on the default Tariff', async () => {
    const tariffId = (await defaultTariff(api)).id
    await api.mutate('priceVersions.create', {
      tariffId,
      validFrom: citrineos.startDay,
      energyPrice: '0.4567',
    })
    await expect(
      api.mutate('priceVersions.create', {
        tariffId,
        validFrom: citrineos.nextDay,
        energyPrice: '0.45678',
      }),
    ).rejects.toThrow()

    expect(await defaultTariff(api)).toMatchObject({
      priceKind: 'gross',
      priceVersions: [{ validFrom: citrineos.startDay, energyPrice: '0.4567' }],
    })
  })

  it('creates a Draft with the Transactions of the Customer in the Billing Period', async () => {
    const { id } = await api.mutate<{ id: string }>('invoices.createDraft', {
      customerId: customer.id,
      period: month(citrineos.startDay),
    })

    draft = await api.query<Invoice>('invoices.get', { id })
    expect(draft).toMatchObject({
      state: 'draft',
      number: null,
      customer: { name: 'Erika Mustermann', customerNumber: 10001 },
      lines: [
        {
          label: 'Testkarte Blau',
          stationName: 'SIM-16',
          meterStartWh: 1_500_000,
          meterStopWh: 1_507_250,
          quantity: '7.250',
          unitPrice: '0.4567',
          amountCents: 331,
        },
      ],
      totals: { grossCents: 331, vatCents: 53, netCents: 278 },
    })
  })

  it('leaves a Transaction that is on a Draft out of a second Draft', async () => {
    await expect(
      api.mutate('invoices.createDraft', {
        customerId: customer.id,
        period: month(citrineos.startDay),
      }),
    ).rejects.toThrow('noTransactionsForDraft')
  })

  it('refuses to delete an Assignment while its Transactions are on a Draft', async () => {
    const detail = await api.query<{ assignments: { id: string }[] }>('customers.get', {
      id: customer.id,
    })

    await expect(
      api.mutate('assignments.delete', { id: detail.assignments[0]?.id }),
    ).rejects.toThrow('assignmentOnDraft')
  })

  it('blocks Issue and names what is missing of the Operator and of the Customer', async () => {
    expect(draft.issueBlockedBy).toEqual([
      'operatorName',
      'operatorAddress',
      'operatorTaxIdentifier',
      'customerAddress',
    ])
    await expect(api.mutate('invoices.issue', { id: draft.id })).rejects.toThrow('issueBlocked')
    expect(await api.query<Invoice>('invoices.get', { id: draft.id })).toMatchObject({
      state: 'draft',
      number: null,
    })
  })

  it('shows the preview of the Draft: the real rendering with a watermark and no number', async () => {
    const preview = await pdf(`/files/invoices/${draft.id}/preview.pdf`)

    expect(preview.status).toBe(200)
    expect(preview.type).toBe('application/pdf')
    const text = await textOf(preview.body)
    expect(text).toContain('ENTWURF')
    expect(text).toContain('Testkarte Blau')
    expect(text).toContain('Gesamtbetrag (brutto) 3,31 €')
    expect(text).not.toContain('Rechnungsnummer')
    // Nothing of it is stored.
    const stored = await t.database.pool.query('SELECT pdf FROM invoices WHERE id = $1', [draft.id])
    expect(stored.rows).toEqual([{ pdf: null }])
  })

  it('follows a price change while it is a Draft', async () => {
    const { id: tariffId, priceVersions: versions } = await defaultTariff(api)
    await api.mutate('priceVersions.create', {
      tariffId,
      validFrom: citrineos.nextDay,
      energyPrice: '0.5',
    })
    const first = versions.find((version) => version.validFrom === citrineos.startDay)
    await api.mutate('priceVersions.delete', { id: first?.id })
    await api.mutate('priceVersions.create', {
      tariffId,
      validFrom: citrineos.startDay,
      energyPrice: '0.45',
    })

    expect(await api.query<Invoice>('invoices.get', { id: draft.id })).toMatchObject({
      lines: [{ quantity: '7.250', unitPrice: '0.4500', amountCents: 326 }], // 3.2625
      totals: { grossCents: 326, vatCents: 52, netCents: 274 },
    })
  })

  it('lifts the block once the Operator and the address of the Customer are entered', async () => {
    await api.mutate('operator.save', operatorMasterData())
    await api.mutate('customers.update', {
      id: customer.id,
      kind: 'private',
      name: 'Erika Mustermann',
      street: 'Heidestraße 17',
      postalCode: '51147',
      city: 'Köln',
      country: 'DE',
    })

    expect((await api.query<Invoice>('invoices.get', { id: draft.id })).issueBlockedBy).toEqual([])
    expect(await api.query('operator.get')).toMatchObject({
      companyName: 'Ladepark Musterhof GmbH',
      taxIdentifiers: { steuernummer: '12/345/67890', ustIdNr: '' },
    })
  })

  it('issues the Invoice: number, date of today, the User and the time', async () => {
    await api.mutate('invoices.issue', { id: draft.id })

    // The clock of the test stands at 1 March 2027, 09:00 in Berlin.
    expect(await api.query<Invoice>('invoices.get', { id: draft.id })).toMatchObject({
      state: 'issued',
      number: 'RE-2027-0001',
      issuedOn: '2027-03-01',
      issuedAt: '2027-03-01T08:00:00.000Z',
      issuedBy: 'Erika Mustermann',
      issueBlockedBy: [],
      lines: [{ quantity: '7.250', unitPrice: '0.4500', amountCents: 326 }],
      totals: { grossCents: 326, vatCents: 52, netCents: 274 },
    })
  })

  it('stores the PDF with its SHA-256 hash and hands out the stored one', async () => {
    const issued = await api.query<Invoice>('invoices.get', { id: draft.id })
    const first = await pdf(`/files/invoices/${draft.id}/invoice.pdf`)
    const second = await pdf(`/files/invoices/${draft.id}/invoice.pdf`)

    expect(first.status).toBe(200)
    expect(first.type).toBe('application/pdf')
    expect(createHash('sha256').update(first.body).digest('hex')).toBe(issued.pdfSha256)
    // A PDF rendered again would carry another creation time.
    expect(second.body.equals(first.body)).toBe(true)

    const text = await textOf(first.body)
    expect(text).toContain('Rechnungsnummer RE-2027-0001')
    expect(text).toContain('Rechnungsdatum 01.03.2027')
    expect(text).toContain('Kundennummer 10001')
    expect(text).toContain('Ladepark Musterhof GmbH')
    expect(text).toContain('Steuernummer: 12/345/67890')
    expect(text).toContain('Erika Mustermann')
    expect(text).toContain('51147 Köln')
    expect(text).toContain('SIM-16 Testkarte Blau 1.500,000 1.507,250 7,250 0,45 € 3,26 €')
    expect(text).toContain('Gesamtbetrag (brutto) 3,26 €')
    expect(text).toContain('darin enthaltene Umsatzsteuer (19 %) 0,52 €')
    expect(text).toContain('Nettobetrag 2,74 €')
    expect(text).not.toContain('ENTWURF')
  })

  it('carries the semantics of EN 16931 on the stored Invoice', async () => {
    const { rows } = await t.database.pool.query(
      `SELECT i.jurisdiction, i.currency, i.tax_regime, i.price_kind, i.seller, i.buyer, i.vat_breakdown,
              l.unit_code, l.vat_category, l.vat_rate_basis_points, l.quantity, l.unit_price
         FROM invoices i JOIN invoice_lines l ON l.invoice_id = i.id WHERE i.id = $1`,
      [draft.id],
    )

    expect(rows).toEqual([
      {
        jurisdiction: 'DE',
        currency: 'EUR',
        tax_regime: 'regularVat',
        price_kind: 'gross',
        seller: {
          name: 'Ladepark Musterhof GmbH',
          street: 'Musterstraße 1',
          postalCode: '12345',
          city: 'Musterstadt',
          country: 'DE',
          nameLine2: '',
          taxIdentifiers: [{ scheme: 'steuernummer', value: '12/345/67890' }],
          email: '',
          phone: '',
          website: '',
          bank: null,
          footerText: '',
        },
        buyer: {
          customerNumber: 10001,
          kind: 'private',
          name: 'Erika Mustermann',
          street: 'Heidestraße 17',
          postalCode: '51147',
          city: 'Köln',
          country: 'DE',
          customerReference: '',
        },
        vat_breakdown: [
          { category: 'S', rateBasisPoints: 1900, grossCents: 326, vatCents: 52, netCents: 274 },
        ],
        unit_code: 'KWH',
        vat_category: 'S',
        vat_rate_basis_points: 1900,
        quantity: '7.250',
        unit_price: '0.4500',
      },
    ])
  })

  it('keeps the issued Invoice as it was when Customer, Operator and prices change afterwards', async () => {
    await api.mutate('customers.update', {
      id: customer.id,
      kind: 'private',
      name: 'Erika Musterfrau',
      street: 'Neuer Weg 1',
      postalCode: '50667',
      city: 'Köln',
      country: 'DE',
    })
    await api.mutate(
      'operator.save',
      operatorMasterData({
        companyName: 'Umbenannt GmbH',
        taxIdentifiers: { steuernummer: '', ustIdNr: 'DE123456789' },
      }),
    )

    expect(await api.query<Invoice>('invoices.get', { id: draft.id })).toMatchObject({
      customer: { name: 'Erika Mustermann', customerNumber: 10001 },
      operator: { name: 'Ladepark Musterhof GmbH' },
      totals: { grossCents: 326 },
    })
    // The Customer keeps the number under the new name.
    expect(await api.query('customers.get', { id: customer.id })).toMatchObject({
      name: 'Erika Musterfrau',
      customerNumber: 10001,
    })
  })

  it('refuses to delete a Price Version that priced an issued Invoice', async () => {
    const { priceVersions } = await defaultTariff(api)
    const used = priceVersions.find((version) => version.validFrom === citrineos.startDay)

    await expect(api.mutate('priceVersions.delete', { id: used?.id })).rejects.toThrow(
      'priceVersionOnIssuedInvoice',
    )
  })

  it('refuses to issue an issued Invoice again or to delete it', async () => {
    await expect(api.mutate('invoices.issue', { id: draft.id })).rejects.toThrow('notADraft')
    await expect(api.mutate('invoices.deleteDraft', { id: draft.id })).rejects.toThrow('notADraft')
  })

  describe('with a further Transaction', () => {
    let second: Invoice

    it('leaves the Transaction of the issued Invoice out of the next Draft', async () => {
      citrineos.chargeAgain()
      expect(await api.mutate('sync.run')).toMatchObject({ transactions: 1 })

      const { id } = await api.mutate<{ id: string }>('invoices.createDraft', {
        customerId: customer.id,
        period: month(citrineos.startDay),
      })
      second = await api.query<Invoice>('invoices.get', { id })

      // 20.000 kWh at 0.50, the price from the second day on.
      expect(second.lines).toMatchObject([
        { meterStartWh: 1_507_250, meterStopWh: 1_527_250, quantity: '20.000', amountCents: 1000 },
      ])
    })

    it('lists Drafts and issued Invoices', async () => {
      expect(await api.query('invoices.list')).toMatchObject([
        { state: 'draft', number: null, customerNumber: 10001, totalGrossCents: 1000 },
        { state: 'issued', number: 'RE-2027-0001', customerNumber: 10001, totalGrossCents: 326 },
      ])
    })

    it('deletes a Draft, which frees its Transaction for another Draft', async () => {
      await api.mutate('invoices.deleteDraft', { id: second.id })
      await expect(api.query('invoices.get', { id: second.id })).rejects.toThrow()

      const { id } = await api.mutate<{ id: string }>('invoices.createDraft', {
        customerId: customer.id,
        period: { from: citrineos.nextDay, to: citrineos.nextDay },
      })
      second = await api.query<Invoice>('invoices.get', { id })
      expect(second.lines).toHaveLength(1)
    })

    it('leaves out a Transaction whose start day lies outside the Billing Period', async () => {
      await api.mutate('invoices.deleteDraft', { id: second.id })

      await expect(
        api.mutate('invoices.createDraft', {
          customerId: customer.id,
          period: { from: '2020-01-01', to: '2020-01-31' },
        }),
      ).rejects.toThrow('noTransactionsForDraft')

      const { id } = await api.mutate<{ id: string }>('invoices.createDraft', {
        customerId: customer.id,
        period: month(citrineos.startDay),
      })
      second = await api.query<Invoice>('invoices.get', { id })
    })

    it('never hands out a number twice: the database refuses it', async () => {
      // A counter set back by hand would repeat the number of the first Invoice.
      await t.database.pool.query('UPDATE number_counters SET last_counter = 0')

      await expect(api.mutate('invoices.issue', { id: second.id })).rejects.toThrow()

      expect(await api.query<Invoice>('invoices.get', { id: second.id })).toMatchObject({
        state: 'draft',
        number: null,
      })
      await t.database.pool.query('UPDATE number_counters SET last_counter = 1')
    })

    it('gives the next issued Invoice the next number', async () => {
      await api.mutate('invoices.issue', { id: second.id })

      expect(await api.query<Invoice>('invoices.get', { id: second.id })).toMatchObject({
        number: 'RE-2027-0002',
        customer: { name: 'Erika Musterfrau' },
        operator: { name: 'Umbenannt GmbH' },
      })
    })

    it('refuses to delete an Assignment whose Transactions are on an issued Invoice', async () => {
      const detail = await api.query<{ assignments: { id: string }[] }>('customers.get', {
        id: customer.id,
      })

      await expect(
        api.mutate('assignments.delete', { id: detail.assignments[0]?.id }),
      ).rejects.toThrow('assignmentOnIssuedInvoice')
    })
  })

  describe('the database', () => {
    const sql = (text: string, values: unknown[] = []) => t.database.pool.query(text, values)

    it('refuses any change to an issued Invoice and to its stored PDF', async () => {
      const refused = /an issued Invoice cannot be changed/

      await expect(
        sql('UPDATE invoices SET total_gross_cents = 1 WHERE id = $1', [draft.id]),
      ).rejects.toThrow(refused)
      await expect(
        sql(`UPDATE invoices SET pdf = '\\x00', pdf_sha256 = 'x' WHERE id = $1`, [draft.id]),
      ).rejects.toThrow(refused)
      await expect(
        sql(`UPDATE invoices SET buyer = '{}' WHERE id = $1`, [draft.id]),
      ).rejects.toThrow(refused)
      await expect(
        sql(`UPDATE invoices SET state = 'draft' WHERE id = $1`, [draft.id]),
      ).rejects.toThrow(refused)
      await expect(sql('DELETE FROM invoices WHERE id = $1', [draft.id])).rejects.toThrow(refused)
    })

    it('refuses any change to the lines of an issued Invoice', async () => {
      const refused = /lines of an issued Invoice cannot be changed/

      await expect(
        sql('UPDATE invoice_lines SET amount_cents = 1 WHERE invoice_id = $1', [draft.id]),
      ).rejects.toThrow(refused)
      await expect(
        sql('DELETE FROM invoice_lines WHERE invoice_id = $1', [draft.id]),
      ).rejects.toThrow(refused)
      const other = await sql(
        `SELECT id FROM transactions WHERE citrineos_transaction_id = '3f1c2a50-0000-4000-8000-000000000001'`,
      )
      await expect(
        sql('INSERT INTO invoice_lines (invoice_id, transaction_id) VALUES ($1, $2)', [
          draft.id,
          other.rows[0].id,
        ]),
      ).rejects.toThrow(refused)
    })

    it('refuses a second Draft holding a Transaction that is on a Draft or an issued Invoice', async () => {
      const held = await sql('SELECT transaction_id FROM invoice_lines WHERE invoice_id = $1', [
        draft.id,
      ])
      const another = await sql(
        `INSERT INTO invoices (customer_id, period_from, period_to, created_at)
         VALUES ($1, '2026-01-01', '2026-01-31', now()) RETURNING id`,
        [customer.id],
      )

      await expect(
        sql('INSERT INTO invoice_lines (invoice_id, transaction_id) VALUES ($1, $2)', [
          another.rows[0].id,
          held.rows[0].transaction_id,
        ]),
      ).rejects.toThrow(/invoice_lines_transaction_id_unique/)
      await sql('DELETE FROM invoices WHERE id = $1', [another.rows[0].id])
    })

    it('refuses an Invoice that is issued without having been a Draft', async () => {
      const columns = await sql(
        `SELECT string_agg(quote_ident(column_name), ', ') AS list FROM information_schema.columns
          WHERE table_name = 'invoices' AND column_name NOT IN ('id', 'number')`,
      )
      const { list } = columns.rows[0]

      await expect(
        sql(
          `INSERT INTO invoices (number, ${list}) SELECT 'RE-2027-9999', ${list} FROM invoices WHERE id = $1`,
          [draft.id],
        ),
      ).rejects.toThrow(/an Invoice is issued from a Draft/)
    })

    it('refuses to issue an Invoice that has no lines, or a line that is not frozen', async () => {
      const issueByHand = (id: string) =>
        sql(
          `UPDATE invoices SET (state, number, issued_on, issued_at, issued_by, jurisdiction, time_zone, currency,
                  tax_regime, price_kind, seller, buyer, total_gross_cents, total_vat_cents, total_net_cents,
                  vat_breakdown, pdf, pdf_sha256)
              = (SELECT state, 'RE-2027-9998', issued_on, issued_at, issued_by, jurisdiction, time_zone, currency,
                  tax_regime, price_kind, seller, buyer, total_gross_cents, total_vat_cents, total_net_cents,
                  vat_breakdown, pdf, pdf_sha256 FROM invoices WHERE id = $2)
            WHERE id = $1`,
          [id, draft.id],
        )
      const empty = await sql(
        `INSERT INTO invoices (customer_id, period_from, period_to, created_at)
         VALUES ($1, '2026-01-01', '2026-01-31', now()) RETURNING id`,
        [customer.id],
      )
      const { id } = empty.rows[0]

      await expect(issueByHand(id)).rejects.toThrow(/without lines cannot be issued/)

      const free = await sql(
        `SELECT id FROM transactions WHERE citrineos_transaction_id = '3f1c2a50-0000-4000-8000-000000000001'`,
      )
      await sql('INSERT INTO invoice_lines (invoice_id, transaction_id) VALUES ($1, $2)', [
        id,
        free.rows[0].id,
      ])
      await expect(issueByHand(id)).rejects.toThrow(/before every line is frozen/)
      await sql('DELETE FROM invoices WHERE id = $1', [id])
    })

    it('refuses a Draft that carries a number', async () => {
      await expect(
        sql(
          `INSERT INTO invoices (customer_id, period_from, period_to, created_at, number)
           VALUES ($1, '2026-01-01', '2026-01-31', now(), 'RE-2027-0003')`,
          [customer.id],
        ),
      ).rejects.toThrow(/invoices_state_check/)
    })

    it('refuses to change a Customer Number', async () => {
      await expect(
        sql('UPDATE customers SET customer_number = 1 WHERE id = $1', [customer.id]),
      ).rejects.toThrow(/Customer Number cannot be changed/)
    })

    it('holds money as whole cents and readings as whole Wh', async () => {
      const { rows } = await sql(
        `SELECT column_name, data_type, numeric_scale FROM information_schema.columns
          WHERE (table_name, column_name) IN (('invoices', 'total_gross_cents'), ('invoice_lines', 'amount_cents'),
                ('invoice_lines', 'unit_price'), ('invoice_lines', 'quantity'), ('price_versions', 'energy_price'),
                ('transactions', 'meter_start_wh'), ('transactions', 'meter_stop_wh'))
          ORDER BY table_name, column_name`,
      )

      expect(rows.map((row) => [row.column_name, row.data_type, row.numeric_scale])).toEqual([
        ['amount_cents', 'integer', 0],
        ['quantity', 'numeric', 3],
        ['unit_price', 'numeric', 4],
        ['total_gross_cents', 'integer', 0],
        ['energy_price', 'numeric', 4],
        ['meter_start_wh', 'integer', 0],
        ['meter_stop_wh', 'integer', 0],
      ])
    })
  })

  describe('the time zone of the instance', () => {
    it('is fixed once an Invoice is issued: the service refuses to start with another', async () => {
      expect(await refusalToStart(t.database.db, { timeZone, jurisdiction: 'DE' })).toBeUndefined()
      expect(
        await refusalToStart(t.database.db, { timeZone: 'America/New_York', jurisdiction: 'DE' }),
      ).toMatch(/TIME_ZONE.*Europe\/Berlin/)
    })
  })
})

describe('before the first Issue', () => {
  let t: TestApp
  beforeAll(async () => {
    t = await startTestApp()
  })
  afterAll(() => t.stop())

  it('starts with any time zone', async () => {
    expect(
      await refusalToStart(t.database.db, { timeZone: 'America/New_York', jurisdiction: 'DE' }),
    ).toBeUndefined()
  })

  it('has a default Tariff with gross prices and no Price Version', async () => {
    t.provider.signInAs(erika)
    const browser = t.openBrowser()
    await browser.get('/auth/login')

    expect(await defaultTariff(apiOf(t.app, browser))).toMatchObject({
      priceKind: 'gross',
      priceVersions: [],
    })
  })

  it('says that the sync failed when CitrineOS cannot be read, and copies nothing', async () => {
    t.provider.signInAs(erika)
    const browser = t.openBrowser()
    await browser.get('/auth/login')
    const api = apiOf(t.app, browser)

    await expect(api.mutate('sync.run')).rejects.toThrow('syncFailed')
    expect(await api.query('transactions.list')).toEqual([])
  })

  it('refuses the PDF routes without a session', async () => {
    const response = await t.app.inject({
      method: 'GET',
      url: '/files/invoices/00000000-0000-4000-8000-000000000000/preview.pdf',
    })

    expect(response.statusCode).toBe(401)
  })
})
