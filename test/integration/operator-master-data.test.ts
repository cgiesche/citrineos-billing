import { extractText } from 'unpdf'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayOf } from '../../src/server/billing/rules.ts'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp, timeZone } from '../support/app.ts'
import type { Browser } from '../support/browser.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

const dayMs = 24 * 60 * 60 * 1000

/**
 * The recorded CitrineOS with five finished OCPP 1.6 Transactions of one
 * Authorization, one per day from the day of the recorded one on.
 */
function testCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Record<
    string,
    unknown
  > & { startTime: string; endTime: string }
  const later = (time: string, days: number) =>
    new Date(new Date(time).getTime() + days * dayMs).toISOString()
  for (const days of [1, 2, 3, 4]) {
    tables.Transactions.push({
      ...recorded,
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
    reader: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
    /** The start day of the Transaction `days` after the recorded one. */
    day: (days: number) => dayOf(new Date(later(recorded.startTime, days)), timeZone),
  }
}

async function textOf(pdf: Buffer) {
  const { text } = await extractText(new Uint8Array(pdf), { mergePages: true })
  return text.replace(/\s+/g, ' ')
}

/** A PNG of one pixel. */
const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

const complete = {
  companyName: 'Ladepark Musterhof',
  nameLine2: 'Inhaberin Erika Mustermann',
  street: 'Musterstraße 1',
  postalCode: '12345',
  city: 'Musterstadt',
  country: 'DE',
  taxIdentifiers: { steuernummer: '12/345/67890', ustIdNr: 'DE123456789' },
  email: 'rechnung@ladepark.example',
  phone: '+49 30 1234567',
  website: 'www.ladepark.example',
  accountHolder: '',
  iban: 'DE89 3704 0044 0532 0130 00',
  bic: 'COBADEFFXXX',
  bankName: 'Musterbank',
  paymentTermDays: 14,
  footerTexts: {
    de: 'Ladepark Musterhof GmbH · Sitz Musterstadt · Amtsgericht Musterstadt HRB 1234',
    en: 'Ladepark Musterhof GmbH · registered in Musterstadt · HRB 1234',
  },
}

type Operator = typeof complete & {
  paymentTermDays: number | null
  logo: { mediaType: string; dataUrl: string } | null
}
type Invoice = {
  id: string
  state: 'draft' | 'issued'
  number: string | null
  pdfSha256: string | null
  operator: Record<string, unknown>
  issueBlockedBy: string[]
}
type Range = {
  range: string
  prefix: string
  withYear: boolean
  counterDigits: number
  nextCounter: number
  nextNumber: string
}

describe('Operator master data and number formats', () => {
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

  /** A Draft holding the one Transaction that started `days` after the recorded one. */
  const draftOfDay = async (days: number) => {
    const day = citrineos.day(days)
    const { id } = await api.mutate<{ id: string }>('invoices.createDraft', {
      customerId,
      period: { from: day, to: day },
    })
    return id
  }
  const invoice = (id: string) => api.query<Invoice>('invoices.get', { id })
  const storedPdf = async (id: string) =>
    (
      await t.app.inject({
        method: 'GET',
        url: `/files/invoices/${id}/invoice.pdf`,
        cookies: browser.cookies(),
      })
    ).rawPayload
  const ranges = () => api.query<Range[]>('numberRanges.list')
  const invoiceRange = { range: 'invoice', prefix: 'RE', withYear: true, counterDigits: 4 }
  /** A year on, the session has ended: the User logs in again. */
  const aYearLater = async () => {
    t.advanceClock(366 * dayMs)
    await browser.get('/auth/login')
  }

  beforeAll(async () => {
    t = await startTestApp({ citrineos: citrineos.reader })
    t.provider.signInAs(erika)
    browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)

    await api.mutate('sync.run')
    customerId = (await api.mutate<{ id: string }>('customers.create', customer)).id
    const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
    const card = authorizations.find((authorization) => authorization.label === 'Testkarte Blau')
    await api.mutate('assignments.create', { customerId, authorizationId: card?.id })
    await api.mutate('priceVersions.create', { validFrom: citrineos.day(0), energyPrice: '0.5' })
  })
  afterAll(() => t.stop())

  describe('the company master data', () => {
    it('starts empty, with a payment term of 14 days', async () => {
      expect(await api.query<Operator>('operator.get')).toMatchObject({
        companyName: '',
        iban: '',
        paymentTermDays: 14,
        footerTexts: { de: '', en: '' },
        logo: null,
      })
    })

    it('holds every field of the list', async () => {
      await api.mutate('operator.save', complete)

      expect(await api.query<Operator>('operator.get')).toEqual({
        ...complete,
        // Stored without spaces.
        iban: 'DE89370400440532013000',
        logo: null,
      })
    })

    it('refuses an IBAN whose checksum fails, and keeps what was stored', async () => {
      await expect(
        api.mutate('operator.save', { ...complete, iban: 'DE89 3704 0044 0532 0130 01' }),
      ).rejects.toThrow('ibanInvalid')

      expect(await api.query<Operator>('operator.get')).toMatchObject({
        iban: 'DE89370400440532013000',
      })
    })

    it('takes an IBAN without BIC and bank name, and no bank details at all', async () => {
      await api.mutate('operator.save', { ...complete, bic: '', bankName: '' })
      expect(await api.query<Operator>('operator.get')).toMatchObject({
        iban: 'DE89370400440532013000',
        bic: '',
        bankName: '',
      })

      await api.mutate('operator.save', { ...complete, iban: '', bic: '', bankName: '' })
      expect(await api.query<Operator>('operator.get')).toMatchObject({ iban: '' })
    })

    it('refuses a BIC that is not shaped like one', async () => {
      await expect(api.mutate('operator.save', { ...complete, bic: 'MUSTERBANK' })).rejects.toThrow(
        'bicInvalid',
      )
    })

    it('holds the payment term as one whole number of days', async () => {
      await expect(
        api.mutate('operator.save', { ...complete, paymentTermDays: 7.5 }),
      ).rejects.toThrow()
      await expect(
        api.mutate('operator.save', { ...complete, paymentTermDays: -1 }),
      ).rejects.toThrow()

      await api.mutate('operator.save', { ...complete, paymentTermDays: 30 })
      expect(await api.query<Operator>('operator.get')).toMatchObject({ paymentTermDays: 30 })
    })

    it('holds a logo, refuses a file that is no image, and lets the logo go again', async () => {
      await expect(
        api.mutate('operator.saveLogo', { data: Buffer.from('no image').toString('base64') }),
      ).rejects.toThrow('logoUnreadable')
      expect(await api.query<Operator>('operator.get')).toMatchObject({ logo: null })

      await api.mutate('operator.saveLogo', { data: png })
      expect(await api.query<Operator>('operator.get')).toMatchObject({
        logo: { mediaType: 'image/png', dataUrl: `data:image/png;base64,${png}` },
      })

      await api.mutate('operator.removeLogo')
      expect(await api.query<Operator>('operator.get')).toMatchObject({ logo: null })
    })
  })

  describe('Issue of an Invoice', () => {
    let draftId: string
    const blockers = async () => (await invoice(draftId)).issueBlockedBy
    const saveOperator = (change: Record<string, unknown>) =>
      api.mutate('operator.save', { ...complete, ...change })
    const saveCustomer = (change: Partial<typeof customer>) =>
      api.mutate('customers.update', { id: customerId, ...customer, ...change })

    beforeAll(async () => {
      draftId = await draftOfDay(0)
    })

    it('is not blocked when Operator, Customer and payment term are complete', async () => {
      await saveOperator({})

      expect(await blockers()).toEqual([])
    })

    it('is blocked while the Operator has no name', async () => {
      await saveOperator({ companyName: '' })

      expect(await blockers()).toEqual(['operatorName'])
      await expect(api.mutate('invoices.issue', { id: draftId })).rejects.toThrow('issueBlocked')
      expect(await invoice(draftId)).toMatchObject({ state: 'draft', number: null })
    })

    it.each(['street', 'postalCode', 'city', 'country'] as const)(
      'is blocked while the address of the Operator has no %s',
      async (part) => {
        await saveOperator({ [part]: '' })

        expect(await blockers()).toEqual(['operatorAddress'])
        await expect(api.mutate('invoices.issue', { id: draftId })).rejects.toThrow('issueBlocked')
      },
    )

    it('is blocked while the Operator has neither Steuernummer nor USt-IdNr.', async () => {
      await saveOperator({ taxIdentifiers: { steuernummer: '', ustIdNr: '' } })

      expect(await blockers()).toEqual(['operatorTaxIdentifier'])
      await expect(api.mutate('invoices.issue', { id: draftId })).rejects.toThrow('issueBlocked')
    })

    it('needs only one of the two tax identifiers', async () => {
      await saveOperator({ taxIdentifiers: { steuernummer: '12/345/67890', ustIdNr: '' } })
      expect(await blockers()).toEqual([])

      await saveOperator({ taxIdentifiers: { steuernummer: '', ustIdNr: 'DE123456789' } })
      expect(await blockers()).toEqual([])
    })

    it('is blocked while there is no payment term; a term of 0 days is one', async () => {
      await saveOperator({ paymentTermDays: null })

      expect(await blockers()).toEqual(['paymentTerm'])
      await expect(api.mutate('invoices.issue', { id: draftId })).rejects.toThrow('issueBlocked')

      await saveOperator({ paymentTermDays: 0 })
      expect(await blockers()).toEqual([])
    })

    it('is blocked while the address of the Customer is incomplete', async () => {
      await saveOperator({})
      await saveCustomer({ postalCode: '' })

      expect(await blockers()).toEqual(['customerAddress'])
      await expect(api.mutate('invoices.issue', { id: draftId })).rejects.toThrow('issueBlocked')
      await saveCustomer({})
    })

    it('is blocked while the Customer has no name', async () => {
      // The API refuses a Customer without a name; one could only get here another way.
      await t.database.pool.query(`UPDATE customers SET name = '' WHERE id = $1`, [customerId])

      expect(await blockers()).toEqual(['customerName'])
      await expect(api.mutate('invoices.issue', { id: draftId })).rejects.toThrow('issueBlocked')
      await saveCustomer({})
    })

    it('names every cause at once', async () => {
      await saveOperator({
        companyName: '',
        city: '',
        taxIdentifiers: { steuernummer: '', ustIdNr: '' },
        paymentTermDays: null,
      })
      await saveCustomer({ street: '' })

      expect(await blockers()).toEqual([
        'operatorName',
        'operatorAddress',
        'operatorTaxIdentifier',
        'customerAddress',
        'paymentTerm',
      ])
      await saveCustomer({})
    })

    it('is not blocked without bank details and without the optional master data', async () => {
      await saveOperator({
        nameLine2: '',
        email: '',
        phone: '',
        website: '',
        iban: '',
        bic: '',
        bankName: '',
        footerTexts: { de: '', en: '' },
      })

      expect(await blockers()).toEqual([])
    })

    describe('with complete master data and a logo', () => {
      let before: Invoice
      let pdfBefore: Buffer

      beforeAll(async () => {
        await saveOperator({})
        await api.mutate('operator.saveLogo', { data: png })
        await api.mutate('invoices.issue', { id: draftId })
        before = await invoice(draftId)
        pdfBefore = await storedPdf(draftId)
      })

      it('freezes the master data on the Invoice, the company name as account holder', async () => {
        expect(before).toMatchObject({
          state: 'issued',
          number: 'RE-2027-0001',
          paymentTermDays: 14,
          operator: {
            name: 'Ladepark Musterhof',
            nameLine2: 'Inhaberin Erika Mustermann',
            street: 'Musterstraße 1',
            postalCode: '12345',
            city: 'Musterstadt',
            country: 'DE',
            taxIdentifiers: [
              { scheme: 'steuernummer', value: '12/345/67890' },
              { scheme: 'ustIdNr', value: 'DE123456789' },
            ],
            email: 'rechnung@ladepark.example',
            phone: '+49 30 1234567',
            website: 'www.ladepark.example',
            bank: {
              accountHolder: 'Ladepark Musterhof',
              iban: 'DE89370400440532013000',
              bic: 'COBADEFFXXX',
              bankName: 'Musterbank',
            },
            footerText: complete.footerTexts.de,
          },
        })
      })

      it('prints sender block, logo and the German footer text', async () => {
        const text = await textOf(pdfBefore)

        expect(text).toContain('Ladepark Musterhof Inhaberin Erika Mustermann Musterstraße 1')
        expect(text).toContain('rechnung@ladepark.example')
        expect(text).toContain('+49 30 1234567')
        expect(text).toContain('www.ladepark.example')
        expect(text).toContain('Steuernummer: 12/345/67890')
        expect(text).toContain('USt-IdNr.: DE123456789')
        expect(text).toContain(complete.footerTexts.de)
        expect(text).not.toContain(complete.footerTexts.en)
        expect(pdfBefore.includes('/Subtype /Image')).toBe(true)
      })

      it('touches no issued Invoice when the master data is edited afterwards', async () => {
        await api.mutate('operator.save', {
          companyName: 'Umbenannt GmbH',
          nameLine2: '',
          street: 'Neuer Weg 2',
          postalCode: '54321',
          city: 'Neustadt',
          country: 'AT',
          taxIdentifiers: { steuernummer: '', ustIdNr: 'ATU12345678' },
          email: 'neu@umbenannt.example',
          phone: '',
          website: '',
          accountHolder: 'Max Mustermann',
          iban: 'AT611904300234573201',
          bic: '',
          bankName: '',
          paymentTermDays: 30,
          footerTexts: { de: 'Neuer Fußtext', en: 'New footer' },
        })
        await api.mutate('operator.removeLogo')

        expect(await invoice(draftId)).toEqual(before)
        expect((await storedPdf(draftId)).equals(pdfBefore)).toBe(true)
      })

      it('freezes the edited master data on the next Invoice, which has no logo', async () => {
        const id = await draftOfDay(1)
        await api.mutate('invoices.issue', { id })

        expect(await invoice(id)).toMatchObject({
          number: 'RE-2027-0002',
          paymentTermDays: 30,
          operator: {
            name: 'Umbenannt GmbH',
            nameLine2: '',
            country: 'AT',
            taxIdentifiers: [{ scheme: 'ustIdNr', value: 'ATU12345678' }],
            phone: '',
            bank: { accountHolder: 'Max Mustermann', iban: 'AT611904300234573201' },
            footerText: 'Neuer Fußtext',
          },
        })
        const pdf = await storedPdf(id)
        expect(pdf.includes('/Subtype /Image')).toBe(false)
        expect(await textOf(pdf)).toContain('Neuer Fußtext')
        // The first Invoice still is what it was.
        expect(await invoice(draftId)).toEqual(before)
      })
    })
  })

  describe('the number ranges', () => {
    it('are two, each with its format and the number it hands out next', async () => {
      // Two Invoices are issued; the clock of the test stands in 2027.
      expect(await ranges()).toEqual([
        { ...invoiceRange, nextCounter: 3, nextNumber: 'RE-2027-0003' },
        {
          range: 'chargingReceipt',
          prefix: 'LB',
          withYear: true,
          counterDigits: 4,
          nextCounter: 1,
          nextNumber: 'LB-2027-0001',
        },
      ])
    })

    it('refuse a start value that could repeat an existing number', async () => {
      await expect(
        api.mutate('numberRanges.save', { ...invoiceRange, nextCounter: 2 }),
      ).rejects.toThrow('numberCouldRepeat')
      await expect(
        api.mutate('numberRanges.save', { ...invoiceRange, nextCounter: 1 }),
      ).rejects.toThrow('numberCouldRepeat')

      expect((await ranges())[0]).toMatchObject({ nextNumber: 'RE-2027-0003' })
    })

    it('refuse a format that could repeat an existing number', async () => {
      // `RE-2027` without year and counter 2 spells RE-2027-0002.
      await expect(
        api.mutate('numberRanges.save', {
          range: 'invoice',
          prefix: 'RE-2027',
          withYear: false,
          counterDigits: 4,
          nextCounter: 2,
        }),
      ).rejects.toThrow('numberCouldRepeat')

      expect((await ranges())[0]).toMatchObject({ prefix: 'RE', nextNumber: 'RE-2027-0003' })
    })

    it('refuse a format the other range has', async () => {
      await expect(
        api.mutate('numberRanges.save', { ...invoiceRange, prefix: 'LB', nextCounter: 1 }),
      ).rejects.toThrow('numberFormatOfOtherRange')
      await expect(
        api.mutate('numberRanges.save', {
          range: 'chargingReceipt',
          prefix: 'RE',
          withYear: true,
          counterDigits: 6,
          nextCounter: 1,
        }),
      ).rejects.toThrow('numberFormatOfOtherRange')
    })

    it('take a start value: the next Invoice issued carries it', async () => {
      await api.mutate('numberRanges.save', { ...invoiceRange, nextCounter: 147 })
      expect((await ranges())[0]).toMatchObject({ nextCounter: 147, nextNumber: 'RE-2027-0147' })

      const id = await draftOfDay(2)
      // Looking at a Draft, or its preview, uses up no number.
      expect(await invoice(id)).toMatchObject({ number: null })
      await api.mutate('invoices.issue', { id })

      expect(await invoice(id)).toMatchObject({ number: 'RE-2027-0147' })
      expect((await ranges())[0]).toMatchObject({ nextNumber: 'RE-2027-0148' })
    })

    it('apply a new format to future numbers only', async () => {
      await api.mutate('numberRanges.save', {
        range: 'invoice',
        prefix: 'R',
        withYear: true,
        counterDigits: 6,
        nextCounter: 148,
      })
      await api.mutate('numberRanges.save', {
        range: 'chargingReceipt',
        prefix: 'B',
        withYear: false,
        counterDigits: 3,
        nextCounter: 5,
      })

      expect(await ranges()).toMatchObject([
        { range: 'invoice', nextNumber: 'R-2027-000148' },
        { range: 'chargingReceipt', nextNumber: 'B-005' },
      ])
      const issued = await api.query<{ number: string | null }[]>('invoices.list')
      expect(issued.map(({ number }) => number).sort()).toEqual([
        'RE-2027-0001',
        'RE-2027-0002',
        'RE-2027-0147',
      ])
    })

    it('restart the counter in a new year when the format contains the year', async () => {
      await aYearLater()

      expect(await ranges()).toMatchObject([
        { range: 'invoice', nextCounter: 1, nextNumber: 'R-2028-000001' },
        // Without the year the counter goes on.
        { range: 'chargingReceipt', nextCounter: 5, nextNumber: 'B-005' },
      ])
      const id = await draftOfDay(3)
      await api.mutate('invoices.issue', { id })
      expect(await invoice(id)).toMatchObject({ number: 'R-2028-000001' })
    })

    it('count on over the years when the format contains no year', async () => {
      await api.mutate('numberRanges.save', {
        range: 'invoice',
        prefix: 'R',
        withYear: false,
        counterDigits: 3,
        nextCounter: 7,
      })
      const id = await draftOfDay(4)
      await api.mutate('invoices.issue', { id })
      expect(await invoice(id)).toMatchObject({ number: 'R-007' })

      await aYearLater()
      expect((await ranges())[0]).toMatchObject({ nextCounter: 8, nextNumber: 'R-008' })
    })

    it('refuse a format that is not prefix, year and counter', async () => {
      await expect(
        api.mutate('numberRanges.save', { ...invoiceRange, prefix: 'RE 2027', nextCounter: 1 }),
      ).rejects.toThrow()
      await expect(
        api.mutate('numberRanges.save', { ...invoiceRange, counterDigits: 0, nextCounter: 1 }),
      ).rejects.toThrow()
      await expect(
        api.mutate('numberRanges.save', { ...invoiceRange, prefix: 'X', nextCounter: 0 }),
      ).rejects.toThrow()
    })
  })
})
