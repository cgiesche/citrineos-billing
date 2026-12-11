import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayOf } from '../../src/server/billing/rules.ts'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, ApiRefusal, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp, timeZone } from '../support/app.ts'
import type { Browser } from '../support/browser.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { fictional } from '../support/fictional-jurisdiction.ts'
import { operatorMasterData } from '../support/operator.ts'
import { textOf } from '../support/pdf.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

const dayMs = 24 * 60 * 60 * 1000

/**
 * The recorded CitrineOS with four more finished OCPP 1.6 Transactions of the
 * recorded Authorization, of 10 kWh each, one per day after the recorded one.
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

type Customer = { id: string; documentLanguage: 'de' | 'en' }
type Invoice = {
  id: string
  state: string
  kind: string
  number: string
  language: 'de' | 'en'
  operator: { footerText: string }
}

const footerTexts = {
  de: 'Sitz der Gesellschaft: Musterstadt',
  en: 'Registered office: Musterstadt',
}

const privatePerson = {
  kind: 'private',
  name: 'Erika Mustermann',
  street: 'Heidestraße 17',
  postalCode: '51147',
  city: 'Köln',
  country: 'DE',
}

describe('the document language', () => {
  const citrineos = testCitrineos()
  let t: TestApp
  let browser: Browser
  let api: Api
  let customerId: string

  const setLanguage = (documentLanguage: string) =>
    api.mutate<Customer>('customers.update', {
      ...privatePerson,
      id: customerId,
      documentLanguage,
    })
  /** A Draft holding the Transaction that started `days` after the recorded one. */
  const draftOfDay = async (days: number) =>
    (
      await api.mutate<{ id: string }>('invoices.createDraft', {
        customerId,
        period: { from: citrineos.day(days), to: citrineos.day(days) },
      })
    ).id
  const invoice = (id: string) => api.query<Invoice>('invoices.get', { id })
  const file = (id: string, name: 'preview' | 'invoice') =>
    t.app.inject({
      method: 'GET',
      url: `/files/invoices/${id}/${name}.pdf`,
      cookies: browser.cookies(),
    })

  beforeAll(async () => {
    t = await startTestApp({ citrineos: citrineos.reader })
    t.provider.signInAs(erika)
    browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)

    await api.mutate('sync.run')
    await api.mutate(
      'operator.save',
      operatorMasterData({ iban: 'DE89 3704 0044 0532 0130 00', footerTexts }),
    )
    const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
    const card = authorizations.find((authorization) => authorization.label === 'Testkarte Blau')
    customerId = (await api.mutate<Customer>('customers.create', privatePerson)).id
    await api.mutate('assignments.create', { customerId, authorizationId: card?.id })
    await api.mutate('priceVersions.create', { validFrom: citrineos.day(0), energyPrice: '0.5' })
  })
  afterAll(() => t.stop())

  describe('of a Customer', () => {
    it('is German unless chosen', async () => {
      expect(await api.query<Customer>('customers.get', { id: customerId })).toMatchObject({
        documentLanguage: 'de',
      })
    })

    it('is German or English', async () => {
      expect(await setLanguage('en')).toMatchObject({ documentLanguage: 'en' })
      expect(await api.query<Customer>('customers.get', { id: customerId })).toMatchObject({
        documentLanguage: 'en',
      })

      const created = await api.mutate<Customer>('customers.create', {
        ...privatePerson,
        name: 'John Doe',
        documentLanguage: 'en',
      })
      expect(created.documentLanguage).toBe('en')
    })

    it('is no third language', async () => {
      const refused = await setLanguage('fr').then(
        () => undefined,
        (error: unknown) => error,
      )

      expect(refused).toBeInstanceOf(ApiRefusal)
      expect((refused as ApiRefusal).code).toBe('BAD_REQUEST')
      expect(await api.query<Customer>('customers.get', { id: customerId })).toMatchObject({
        documentLanguage: 'en',
      })
    })

    it('stays when master data is saved without naming it', async () => {
      await api.mutate('customers.update', { ...privatePerson, id: customerId })

      expect(await api.query<Customer>('customers.get', { id: customerId })).toMatchObject({
        documentLanguage: 'en',
      })
    })
  })

  describe('of an Invoice', () => {
    let english: string
    let german: string
    let englishPdf: Buffer

    it('is that of the Customer as of now on a Draft, preview included', async () => {
      english = await draftOfDay(1)

      expect((await invoice(english)).language).toBe('en')
      const preview = await file(english, 'preview')
      expect(preview.headers['content-disposition']).toBe('inline; filename="Invoice-Draft.pdf"')
      const text = await textOf(preview.rawPayload)
      expect(text).toContain('DRAFT')
      expect(text).toContain('Billing Period')
      expect(text).toContain(footerTexts.en)

      await setLanguage('de')
      expect((await invoice(english)).language).toBe('de')
      const germanPreview = await file(english, 'preview')
      expect(germanPreview.headers['content-disposition']).toBe(
        'inline; filename="Rechnung-Entwurf.pdf"',
      )
      expect(await textOf(germanPreview.rawPayload)).toContain('ENTWURF')
      await setLanguage('en')
    })

    it('is frozen at Issue, with the footer text of that language', async () => {
      await api.mutate('invoices.issue', { id: english })

      const issued = await invoice(english)
      expect(issued).toMatchObject({
        state: 'issued',
        language: 'en',
        operator: { footerText: footerTexts.en },
      })
      const stored = await file(english, 'invoice')
      expect(stored.headers['content-disposition']).toBe(
        `inline; filename="Invoice-${issued.number}.pdf"`,
      )
      englishPdf = stored.rawPayload
      const text = await textOf(englishPdf)
      expect(text).toContain(`Invoice number ${issued.number}`)
      expect(text).toContain('Invoice date 1 Mar 2027')
      expect(text).toContain('Total (gross) €5.00')
      expect(text).toContain('Payable by 15 Mar 2027 without deduction.')
      expect(text).toContain(
        'The energy quantities are the difference between the end and start readings of the meter',
      )
      expect(text).toContain(`${footerTexts.en} Page 1 of 1`)
      expect(text).not.toContain(footerTexts.de)
      expect(text).not.toContain('Rechnung')
      // The Label of the Authorization is one text, printed as it is.
      expect(text).toContain('Testkarte Blau')
    })

    it('stays on the issued Invoice when the Customer changes it', async () => {
      await setLanguage('de')

      expect((await invoice(english)).language).toBe('en')
      expect((await file(english, 'invoice')).rawPayload.equals(englishPdf)).toBe(true)
    })

    it('is the new one on the next Invoice of the Customer', async () => {
      german = await draftOfDay(2)
      await api.mutate('invoices.issue', { id: german })

      const issued = await invoice(german)
      expect(issued).toMatchObject({ language: 'de', operator: { footerText: footerTexts.de } })
      const stored = await file(german, 'invoice')
      expect(stored.headers['content-disposition']).toBe(
        `inline; filename="Rechnung-${issued.number}.pdf"`,
      )
      const text = await textOf(stored.rawPayload)
      expect(text).toContain(`Rechnungsnummer ${issued.number}`)
      expect(text).toContain('Gesamtbetrag (brutto) 5,00 €')
      expect(text).toContain(`${footerTexts.de} Seite 1 von 1`)
      expect(text).not.toContain(footerTexts.en)
      expect(text).toContain('Testkarte Blau')
    })

    it('is recorded on the stored document', async () => {
      const { rows } = await t.database.pool.query(
        'SELECT id, language FROM invoices WHERE id = ANY($1)',
        [[english, german]],
      )

      expect(rows).toHaveLength(2)
      expect(rows).toContainEqual({ id: english, language: 'en' })
      expect(rows).toContainEqual({ id: german, language: 'de' })
    })

    describe('and its Cancellation Invoice', () => {
      it('inherits English from its original, whatever the Customer and the footer text are by then', async () => {
        // The Customer is German by now, and the Operator has reworded both footer texts.
        await api.mutate(
          'operator.save',
          operatorMasterData({ footerTexts: { de: 'Neuer Fußtext', en: 'New footer' } }),
        )

        const { id } = await api.mutate<{ id: string }>('invoices.cancel', {
          id: english,
          reason: 'falscher Preis',
        })

        const original = await invoice(english)
        const cancellation = await invoice(id)
        expect(cancellation).toMatchObject({
          kind: 'cancellationInvoice',
          language: 'en',
          operator: { footerText: footerTexts.en },
        })
        const stored = await file(id, 'invoice')
        expect(stored.headers['content-disposition']).toBe(
          `inline; filename="Cancellation-Invoice-${cancellation.number}.pdf"`,
        )
        const text = await textOf(stored.rawPayload)
        expect(text).toContain(`Cancellation Invoice Invoice number ${cancellation.number}`)
        expect(text).toContain(
          `Cancellation Invoice for Invoice no. ${original.number} of 1 Mar 2027. It cancels that Invoice in full.`,
        )
        expect(text).toContain('Total (gross) -€5.00')
        expect(text).toContain(`${footerTexts.en} Page 1 of 1`)
        expect(text).not.toContain('Storno')
        expect(text).not.toContain('Rechnung')
        expect(text).not.toContain('Fußtext')
        expect(text).toContain('Testkarte Blau')
      })

      it('inherits German from its original when the Customer is English by then', async () => {
        await setLanguage('en')

        const { id } = await api.mutate<{ id: string }>('invoices.cancel', {
          id: german,
          reason: 'falscher Preis',
        })

        const original = await invoice(german)
        const cancellation = await invoice(id)
        expect(cancellation).toMatchObject({
          language: 'de',
          operator: { footerText: footerTexts.de },
        })
        const stored = await file(id, 'invoice')
        expect(stored.headers['content-disposition']).toBe(
          `inline; filename="Stornorechnung-${cancellation.number}.pdf"`,
        )
        const text = await textOf(stored.rawPayload)
        expect(text).toContain(
          `Stornorechnung zur Rechnung Nr. ${original.number} vom 01.03.2027. Sie hebt die genannte Rechnung vollständig auf.`,
        )
        expect(text).toContain('Gesamtbetrag (brutto) -5,00 €')
        expect(text).not.toContain('Cancellation')
      })
    })
  })
})

describe('the document language under the fictional Jurisdiction', () => {
  const citrineos = testCitrineos()
  let t: TestApp
  let browser: Browser
  let api: Api
  afterAll(() => t.stop())

  it('names the correction document and words its texts in English its own way', async () => {
    t = await startTestApp({ citrineos: citrineos.reader, jurisdiction: fictional })
    t.provider.signInAs(erika)
    browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)
    await api.mutate('sync.run')
    // The UI names the correction document as the Jurisdiction does, in either language.
    expect(await api.query('session.me')).toMatchObject({
      jurisdiction: {
        country: 'ZZ',
        cancellationInvoice: { title: { de: 'Rücknahmebeleg', en: 'Reversal Note' } },
      },
    })
    const [scheme] = fictional.operatorTaxIdentifiers
    await api.mutate(
      'operator.save',
      operatorMasterData({ taxIdentifiers: { [scheme?.scheme ?? '']: 'R-4711' } }),
    )
    const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
    const card = authorizations.find((authorization) => authorization.label === 'Testkarte Blau')
    const customer = await api.mutate<Customer>('customers.create', {
      ...privatePerson,
      documentLanguage: 'en',
    })
    await api.mutate('assignments.create', { customerId: customer.id, authorizationId: card?.id })
    await api.mutate('priceVersions.create', { validFrom: citrineos.day(0), energyPrice: '0.5' })
    const draft = await api.mutate<{ id: string }>('invoices.createDraft', {
      customerId: customer.id,
      period: { from: citrineos.day(1), to: citrineos.day(1) },
    })
    await api.mutate('invoices.issue', { id: draft.id })

    const { id } = await api.mutate<{ id: string }>('invoices.cancel', {
      id: draft.id,
      reason: 'wrong price',
    })

    const cancellation = await api.query<Invoice>('invoices.get', { id })
    const title = fictional.cancellationInvoice.title.en
    const stored = await t.app.inject({
      method: 'GET',
      url: `/files/invoices/${id}/invoice.pdf`,
      cookies: browser.cookies(),
    })
    expect(stored.headers['content-disposition']).toBe(
      `inline; filename="${title.replace(/ /g, '-')}-${cancellation.number}.pdf"`,
    )
    const text = await textOf(stored.rawPayload)
    expect(text).toContain(`${title} Invoice number ${cancellation.number}`)
    expect(text).not.toContain('Cancellation Invoice')
    expect(text).not.toContain('UStG')
  })
})
