import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayOf } from '../../src/server/billing/rules.ts'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp, timeZone } from '../support/app.ts'
import type { Browser } from '../support/browser.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { operatorMasterData } from '../support/operator.ts'
import { showsQrCode, textOf } from '../support/pdf.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

const dayMs = 24 * 60 * 60 * 1000

/**
 * The recorded CitrineOS with five finished OCPP 1.6 Transactions of one
 * Authorization, one per day from the day of the recorded one on. The one of
 * the third day is of a second Station, which stands at a second Location and
 * has no meter serial number.
 */
function testCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Record<
    string,
    unknown
  > & { startTime: string; endTime: string }
  const later = (time: string, days: number) =>
    new Date(new Date(time).getTime() + days * dayMs).toISOString()
  tables.Locations.push({
    ...tables.Locations[0],
    id: 77,
    name: 'Parkhaus Nord',
    address: 'Nordring 9',
    postalCode: '1010',
    city: 'Wien',
    country: 'AT',
  })
  tables.ChargingStations.push({
    ...tables.ChargingStations.find((station) => station.ocppConnectionName === 'SIM-16'),
    id: 77,
    ocppConnectionName: 'SIM-17',
    meterSerialNumber: null,
    locationId: 77,
  })
  for (const days of [1, 2, 3, 4, 5]) {
    tables.Transactions.push({
      ...recorded,
      ...(days === 2 ? { stationId: 77, locationId: 77 } : {}),
      id: 70 + days,
      transactionId: String(70 + days),
      startTime: later(recorded.startTime, days),
      endTime: later(recorded.endTime, days),
      totalKwh: 10,
      StartTransaction: { meterStart: 1_500_000 + days * 10_000 },
      StopTransaction: { meterStop: 1_510_000 + days * 10_000, idTokenValue: null },
    })
  }
  return {
    tables,
    reader: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
    /** The start day of the Transaction `days` after the recorded one. */
    day: (days: number) => dayOf(new Date(later(recorded.startTime, days)), timeZone),
  }
}

const bankDetails = {
  accountHolder: '',
  iban: 'DE89 3704 0044 0532 0130 00',
  bic: 'COBADEFFXXX',
  bankName: 'Musterbank',
}

type Customer = { id: string; kind: string; customerNumber: number; customerReference: string }
type Invoice = {
  id: string
  state: 'draft' | 'issued'
  number: string | null
  issuedOn: string | null
  dueOn: string | null
  paymentTermDays: number | null
  customer: { customerReference: string }
  totals: { grossCents: number }
  issueBlockedBy: string[]
}

describe('the complete Invoice layout', () => {
  const citrineos = testCitrineos()
  let t: TestApp
  let browser: Browser
  let api: Api
  let customerId: string

  const customer = {
    kind: 'private',
    name: 'Erika Mustermann',
    street: 'Heidestraße 17',
    postalCode: '51147',
    city: 'Köln',
    country: 'DE',
  }

  /** A Draft holding the Transactions that started `from` to `to` days after the recorded one. */
  const draftOfDays = async (from: number, to = from) => {
    const { id } = await api.mutate<{ id: string }>('invoices.createDraft', {
      customerId,
      period: { from: citrineos.day(from), to: citrineos.day(to) },
    })
    return id
  }
  const invoice = (id: string) => api.query<Invoice>('invoices.get', { id })
  const pdf = async (id: string, file: 'invoice' | 'preview') =>
    (
      await t.app.inject({
        method: 'GET',
        url: `/files/invoices/${id}/${file}.pdf`,
        cookies: browser.cookies(),
      })
    ).rawPayload
  const stored = async (id: string) => {
    const { rows } = await t.database.pool.query(
      `SELECT issued_on::text, due_on::text, payment_term_days, stations, buyer FROM invoices WHERE id = $1`,
      [id],
    )
    return rows[0]
  }

  beforeAll(async () => {
    // The clock of the test stands at 1 March 2027.
    t = await startTestApp({ citrineos: citrineos.reader })
    t.provider.signInAs(erika)
    browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)

    await api.mutate('sync.run')
    await api.mutate('operator.save', operatorMasterData(bankDetails))
    customerId = (await api.mutate<{ id: string }>('customers.create', customer)).id
    const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
    const card = authorizations.find((authorization) => authorization.label === 'Testkarte Blau')
    await api.mutate('assignments.create', { customerId, authorizationId: card?.id })
    await api.mutate('priceVersions.create', { validFrom: citrineos.day(0), energyPrice: '0.5' })
  })
  afterAll(() => t.stop())

  describe('the Customer Reference', () => {
    it('is empty on a Customer created without one', async () => {
      expect(await api.query<Customer>('customers.get', { id: customerId })).toMatchObject({
        customerReference: '',
      })
    })

    it('is free text a private Customer can have', async () => {
      await api.mutate('customers.update', {
        id: customerId,
        ...customer,
        customerReference: '  Kostenstelle 4711 ',
      })

      expect(await api.query<Customer>('customers.get', { id: customerId })).toMatchObject({
        kind: 'private',
        customerReference: 'Kostenstelle 4711',
      })
    })

    it('is free text a business Customer can have, given when it is created', async () => {
      const business = await api.mutate<Customer>('customers.create', {
        ...customer,
        kind: 'business',
        name: 'Fuhrpark Beispiel GmbH',
        customerReference: 'Bestellung 2027/15',
      })

      expect(business).toMatchObject({ kind: 'business', customerReference: 'Bestellung 2027/15' })
    })
  })

  describe('an Invoice of an Operator with bank details, for a Customer with a Customer Reference', () => {
    let id: string
    let text: string

    it('shows the due date of an Issue today, and no QR code, on the preview of the Draft', async () => {
      id = await draftOfDays(0)
      const preview = await pdf(id, 'preview')
      const previewText = await textOf(preview)

      expect(previewText).toContain('Zahlbar bis zum 15.03.2027 ohne Abzug.')
      expect(previewText).toContain('Ihr Zeichen Kostenstelle 4711')
      expect(previewText).toContain('IBAN DE89 3704 0044 0532 0130 00')
      expect(previewText).not.toContain('Verwendungszweck')
      expect(showsQrCode(preview)).toBe(false)
      expect(await invoice(id)).toMatchObject({ dueOn: null, paymentTermDays: 14 })
    })

    it('stores the due date and the payment term at Issue', async () => {
      await api.mutate('invoices.issue', { id })

      expect(await invoice(id)).toMatchObject({
        number: 'RE-2027-0001',
        issuedOn: '2027-03-01',
        dueOn: '2027-03-15',
        paymentTermDays: 14,
      })
      expect(await stored(id)).toMatchObject({
        issued_on: '2027-03-01',
        due_on: '2027-03-15',
        payment_term_days: 14,
      })
    })

    it('shows the Customer Reference in the header block, beside number, date, period and Customer Number', async () => {
      text = await textOf(await pdf(id, 'invoice'))
      const day = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeZone: 'UTC' }).format(
        new Date(`${citrineos.day(0)}T00:00:00Z`),
      )

      expect(text).toContain(
        `Rechnungsnummer RE-2027-0001 Rechnungsdatum 01.03.2027 Kundennummer 10001 Ihr Zeichen Kostenstelle 4711 Abrechnungszeitraum ${day} – ${day}`,
      )
    })

    it('says by when to pay: the Invoice date plus the payment term', () => {
      expect(text).toContain('Zahlbar bis zum 15.03.2027 ohne Abzug.')
    })

    it('prints the bank details and the Invoice number as the payment reference', () => {
      // The company is the account holder where the Operator names no other.
      expect(text).toContain(
        'Kontoinhaber Ladepark Musterhof GmbH IBAN DE89 3704 0044 0532 0130 00 BIC COBADEFFXXX Bank Musterbank Verwendungszweck RE-2027-0001',
      )
    })

    it('prints the QR code', async () => {
      expect(showsQrCode(await pdf(id, 'invoice'))).toBe(true)
    })

    it('names the Station once with the name and address of its Location', async () => {
      expect(text).toContain(
        'SIM-16, Zählernummer SIM-METER-16-0001: Musterhof, Musterstraße 1, 12345 Musterstadt',
      )
      expect(text.split('Musterhof,').length - 1).toBe(1)
      expect((await stored(id)).stations).toEqual([
        {
          name: 'SIM-16',
          meterSerialNumber: 'SIM-METER-16-0001',
          meteringStatement: 'notStated',
          location: {
            name: 'Musterhof',
            street: 'Musterstraße 1',
            postalCode: '12345',
            city: 'Musterstadt',
            country: 'DE',
          },
        },
      ])
    })

    it('keeps Customer Reference and Location as they were at Issue', async () => {
      const original = await pdf(id, 'invoice')
      await api.mutate('customers.update', {
        id: customerId,
        ...customer,
        customerReference: '',
      })
      Object.assign(citrineos.tables.Locations[0] ?? {}, { name: 'Neuer Hof' })
      await api.mutate('sync.run')

      expect((await invoice(id)).customer.customerReference).toBe('Kostenstelle 4711')
      expect(await stored(id)).toMatchObject({
        buyer: { customerReference: 'Kostenstelle 4711' },
        stations: [{ name: 'SIM-16', location: { name: 'Musterhof' } }],
      })
      expect((await pdf(id, 'invoice')).equals(original)).toBe(true)
    })
  })

  describe('an Invoice of an Operator without an IBAN, for a Customer without a Customer Reference', () => {
    let id: string
    let text: string

    it('is issued all the same', async () => {
      await api.mutate(
        'operator.save',
        operatorMasterData({ accountHolder: 'Erika Mustermann', bic: 'COBADEFFXXX' }),
      )
      // The Transactions of the second and the third day, which are of two Stations.
      id = await draftOfDays(1, 2)
      expect((await invoice(id)).issueBlockedBy).toEqual([])
      await api.mutate('invoices.issue', { id })
      text = await textOf(await pdf(id, 'invoice'))

      expect(await invoice(id)).toMatchObject({ state: 'issued', dueOn: '2027-03-15' })
    })

    it('says by when to pay and names the payment reference, without bank details or QR code', async () => {
      expect(text).toContain('Zahlbar bis zum 15.03.2027 ohne Abzug.')
      expect(text).toContain('Verwendungszweck RE-2027-0002')
      expect(text).not.toContain('IBAN')
      expect(text).not.toContain('Kontoinhaber')
      expect(text).not.toContain('BIC')
      expect(showsQrCode(await pdf(id, 'invoice'))).toBe(false)
    })

    it('has no row for the Customer Reference', () => {
      expect(text).not.toContain('Ihr Zeichen')
    })

    it('names each of its two Stations once, each with its own Location', async () => {
      // The first Location carries the name the sync has read since.
      expect(text).toContain(
        'SIM-16, Zählernummer SIM-METER-16-0001: Neuer Hof, Musterstraße 1, 12345 Musterstadt',
      )
      expect(text).toContain('SIM-17: Parkhaus Nord, Nordring 9, 1010 Wien, Österreich')
      expect(text.split('Nordring 9').length - 1).toBe(1)
      expect(text.split('Neuer Hof').length - 1).toBe(1)
      expect((await stored(id)).stations).toMatchObject([
        { name: 'SIM-16', location: { name: 'Neuer Hof' } },
        { name: 'SIM-17', location: { name: 'Parkhaus Nord', country: 'AT' } },
      ])
    })
  })

  describe('a payment term of 0 days', () => {
    it('makes the Invoice payable immediately: due on its own date', async () => {
      await api.mutate('operator.save', operatorMasterData({ ...bankDetails, paymentTermDays: 0 }))
      const id = await draftOfDays(3)
      expect(await textOf(await pdf(id, 'preview'))).toContain('Zahlbar sofort ohne Abzug.')
      await api.mutate('invoices.issue', { id })
      const text = await textOf(await pdf(id, 'invoice'))

      expect(text).toContain('Zahlbar sofort ohne Abzug.')
      expect(text).not.toContain('Zahlbar bis')
      expect(await stored(id)).toMatchObject({
        issued_on: '2027-03-01',
        due_on: '2027-03-01',
        payment_term_days: 0,
      })
    })
  })

  describe('an Invoice with a total of 0', () => {
    it('can be issued, and prints the bank details but no QR code', async () => {
      await api.mutate('priceVersions.create', { validFrom: citrineos.day(4), energyPrice: '0' })
      const id = await draftOfDays(4)
      expect(await invoice(id)).toMatchObject({ totals: { grossCents: 0 }, issueBlockedBy: [] })

      await api.mutate('invoices.issue', { id })

      expect(await invoice(id)).toMatchObject({ state: 'issued', totals: { grossCents: 0 } })
      const issued = await pdf(id, 'invoice')
      const text = await textOf(issued)
      expect(text).toContain('Gesamtbetrag (brutto) 0,00 €')
      expect(text).toContain('IBAN DE89 3704 0044 0532 0130 00')
      expect(showsQrCode(issued)).toBe(false)
    })
  })

  describe('an Invoice for a business Customer with a contact person and a VAT ID', () => {
    it('freezes both with the buyer and prints them: the contact person in the address, the VAT ID in the header block', async () => {
      await api.mutate('customers.update', {
        id: customerId,
        ...customer,
        kind: 'business',
        name: 'Fuhrpark Beispiel GmbH',
        contactPerson: 'Petra Muster',
        taxIdentifiers: [{ scheme: 'ustIdNr', value: 'DE123456789' }],
      })
      const id = await draftOfDays(5)
      expect(await textOf(await pdf(id, 'preview'))).toContain('USt-IdNr. (Kunde) DE123456789')
      await api.mutate('invoices.issue', { id })

      // Whatever the Customer is called from now on.
      await api.mutate('customers.update', { id: customerId, ...customer })

      expect((await invoice(id)).customer).toMatchObject({
        name: 'Fuhrpark Beispiel GmbH',
        contactPerson: 'Petra Muster',
        taxIdentifiers: [{ scheme: 'ustIdNr', value: 'DE123456789' }],
      })
      const text = await textOf(await pdf(id, 'invoice'))
      expect(text).toMatch(/Fuhrpark Beispiel GmbH\s+Petra Muster\s+Heidestraße 17/)
      expect(text).toContain('USt-IdNr. (Kunde) DE123456789')
    })
  })
})
