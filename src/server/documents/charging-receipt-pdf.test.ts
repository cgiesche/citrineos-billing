import { describe, expect, it } from 'vitest'
import { fictional } from '../../../test/support/fictional-jurisdiction.ts'
import { showsQrCode, textOf } from '../../../test/support/pdf.ts'
import { germany } from '../jurisdiction/germany.ts'
import {
  type ChargingReceiptDocument,
  chargingReceiptLegal,
  renderChargingReceiptPdf,
} from './charging-receipt-pdf.ts'

/** A Charging Receipt for December 2026, valued by the Strompreispauschale. */
const document: ChargingReceiptDocument = {
  language: 'de',
  number: 'LB-2027-0001',
  issuedOn: '2027-01-20',
  period: { from: '2026-12-01', to: '2026-12-31' },
  timeZone: 'Europe/Berlin',
  replaces: null,
  issuer: {
    name: 'Ladepark Musterhof GmbH',
    nameLine2: '',
    street: 'Musterstraße 1',
    postalCode: '12345',
    city: 'Musterstadt',
    country: 'DE',
    email: '',
    phone: '',
    website: '',
    footerText: '',
  },
  logo: null,
  customer: {
    customerNumber: 10001,
    name: 'Erika Mustermann',
    street: 'Heidestraße 17',
    postalCode: '51147',
    city: 'Köln',
    country: 'DE',
  },
  vehicleReference: 'K-EM 1234 E',
  employerName: 'Beispiel AG',
  employerAddress: 'Werkstraße 5\n50667 Köln',
  stations: [{ name: 'SIM-16', meterSerialNumber: 'MID-4711', meteringStatement: 'notStated' }],
  lines: [
    {
      startedAt: new Date('2026-12-11T03:13:16Z'),
      endedAt: new Date('2026-12-11T04:43:16Z'),
      stationName: 'SIM-16',
      label: 'Testkarte Blau',
      meterStartWh: 1_500_000,
      meterStopWh: 1_507_250,
      quantityWh: 7250,
      unitPriceE4: 3400,
      amountCents: 247,
    },
    {
      startedAt: new Date('2026-12-20T10:00:00Z'),
      endedAt: new Date('2026-12-20T12:00:00Z'),
      stationName: 'SIM-16',
      label: 'Testkarte Blau',
      meterStartWh: 1_507_250,
      meterStopWh: 1_527_250,
      quantityWh: 20_000,
      unitPriceE4: 3400,
      amountCents: 680,
    },
  ],
  subtotals: [],
  totalCents: 927,
  costBasis: {
    method: 'strompreispauschale',
    statutory: { year: 2026, valueE4: 3400 },
    householdPrices: [],
  },
  legal: chargingReceiptLegal(germany, 'de'),
}

/** What leaves the employer out: the Operator addresses the Customer. */
const toCustomer = { employerName: '', employerAddress: '' }

/** A PNG of one pixel. */
const logo = {
  mediaType: 'image/png' as const,
  data: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  ),
}

/** The same Transactions valued by the household supplier price, which changes on 15 December. */
const household: ChargingReceiptDocument = {
  ...document,
  lines: [
    { ...(document.lines[0] as (typeof document.lines)[0]), unitPriceE4: 3333, amountCents: 242 },
    { ...(document.lines[1] as (typeof document.lines)[0]), unitPriceE4: 3555, amountCents: 711 },
  ],
  totalCents: 953,
  costBasis: {
    method: 'householdSupplierPrice',
    statutory: null,
    householdPrices: [
      { validFrom: '2026-07-01', priceE4: 3333 },
      { validFrom: '2026-12-15', priceE4: 3555 },
    ],
  },
}

/** The same Transactions with quantity only. */
const quantityOnly: ChargingReceiptDocument = {
  ...document,
  lines: document.lines.map((line) => ({ ...line, unitPriceE4: null, amountCents: null })),
  totalCents: null,
  costBasis: { method: 'quantityOnly', statutory: null, householdPrices: [] },
}

const english = (of: ChargingReceiptDocument): ChargingReceiptDocument => ({
  ...of,
  language: 'en',
  legal: chargingReceiptLegal(germany, 'en'),
})

/** What no Charging Receipt holds: VAT, a tax number, bank details, a payment block, a Customer Reference. */
async function expectNoInvoiceContent(pdf: Buffer) {
  const text = await textOf(pdf)
  for (const absent of [
    /USt\b/,
    /Umsatzsteuer(?!\saus)/,
    /MwSt/,
    /Mehrwertsteuer/,
    /\bVAT(?! and creates)(?! Act)/,
    /19\s?%/,
    /netto/i,
    /\bnet\b/i,
    /Steuernummer/,
    /tax number/i,
    /IBAN/,
    /BIC/,
    /Zahlbar/,
    /Payable/,
    /Zahlung(?!sforderung)/,
    /Verwendungszweck/,
    /Ihr Zeichen/,
    /Your reference/,
    /Rechnungsnummer/,
    /Invoice number/,
  ]) {
    expect(text).not.toMatch(absent)
  }
  expect(showsQrCode(pdf)).toBe(false)
}

describe('the PDF of an issued Charging Receipt', () => {
  it('is a PDF with its fonts embedded', async () => {
    const pdf = await renderChargingReceiptPdf(document)

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    expect(pdf.includes('/FontFile2')).toBe(true)
  })

  it('shows the title, number, date, Receipt Period and Customer Number', async () => {
    const text = await textOf(await renderChargingReceiptPdf(document))

    expect(text).toContain('Ladebeleg')
    expect(text).toContain('Belegnummer LB-2027-0001')
    expect(text).toContain('Belegdatum 20.01.2027')
    expect(text).toContain('Kundennummer 10001')
    expect(text).toContain('Belegzeitraum 01.12.2026 – 31.12.2026')
    expect(text).not.toContain('ENTWURF')
  })

  it('shows the Operator as issuer with name and address, and the Customer', async () => {
    const text = await textOf(await renderChargingReceiptPdf(document))

    expect(text).toContain('Ladepark Musterhof GmbH')
    expect(text).toContain('Musterstraße 1')
    expect(text).toContain('12345 Musterstadt')
    expect(text).toContain('Erika Mustermann')
    expect(text).toContain('Heidestraße 17')
    expect(text).toContain('51147 Köln')
  })

  it('shows the Customer by name alone where there is no address', async () => {
    const text = await textOf(
      await renderChargingReceiptPdf({
        ...document,
        customer: { ...document.customer, street: '', postalCode: '', city: '', country: '' },
      }),
    )

    expect(text).toContain('Erika Mustermann')
    expect(text).not.toContain('Heidestraße')
  })

  it('addresses a business Customer with its contact person under the company name', async () => {
    const text = await textOf(
      await renderChargingReceiptPdf({
        ...document,
        ...toCustomer,
        customer: {
          ...document.customer,
          name: 'Fuhrpark Beispiel GmbH',
          contactPerson: 'Petra Muster',
        },
      }),
    )

    expect(text).toMatch(/Fuhrpark Beispiel GmbH\s+Petra Muster\s+Heidestraße 17/)
  })

  it('shows the vehicle reference of the Assignment', async () => {
    const text = await textOf(await renderChargingReceiptPdf(document))

    expect(text).toContain('Fahrzeug K-EM 1234 E')
  })

  it('goes from the Customer to the employer where there is one, and names the Operator as issuer', async () => {
    const pdf = await renderChargingReceiptPdf({
      ...document,
      issuer: { ...document.issuer, phone: '+49 30 1234567', footerText: 'HRB 12345' },
      logo,
    })
    const text = await textOf(pdf)

    expect(text).toMatch(/Beispiel AG\s+Werkstraße 5\s+50667 Köln/)
    expect(text).toMatch(/Erika Mustermann\s+Heidestraße 17\s+51147 Köln/)
    expect(text).toContain(
      'Aussteller Ladepark Musterhof GmbH, Musterstraße 1, 12345 Musterstadt (Kundennummer 10001)',
    )
    // Nothing of the Operator looks like the Customer's own; the footer stays the issuer's.
    expect(pdf.includes('/Subtype /Image')).toBe(false)
    expect(text).not.toContain('+49 30 1234567')
    expect(text).toContain('HRB 12345')
  })

  it('goes from the Operator to the Customer where the Assignment names no employer', async () => {
    const text = await textOf(await renderChargingReceiptPdf({ ...document, ...toCustomer }))

    expect(text).not.toContain('Aussteller')
    expect(text).not.toContain('Beispiel AG')
    expect(text).toMatch(/Ladepark Musterhof GmbH\s+Musterstraße 1\s+12345 Musterstadt/)
    expect(text).toContain('Kundennummer 10001')
  })

  it('states that it is not an invoice, in the words of the Jurisdiction', async () => {
    const text = await textOf(await renderChargingReceiptPdf(document))

    expect(text).toContain(
      'Dieser Ladebeleg ist keine Rechnung im Sinne des § 14 UStG. Er weist keine Umsatzsteuer aus und begründet keine Zahlungsforderung.',
    )
  })

  it('shows one line per Transaction, with times in the time zone of the instance', async () => {
    const text = await textOf(await renderChargingReceiptPdf(document))

    expect(text).toContain(
      '11.12.2026, 04:13 11.12.2026, 05:43 SIM-16 Testkarte Blau 1.500,000 1.507,250 7,250 0,34 € 2,47 €',
    )
    expect(text).toContain(
      '20.12.2026, 11:00 20.12.2026, 13:00 SIM-16 Testkarte Blau 1.507,250 1.527,250 20,000 0,34 € 6,80 €',
    )
    expect(text).toContain('Gesamtmenge 27,250 kWh')
    expect(text).toContain('Gesamtbetrag 9,27 €')
  })

  it('names each Station once with its meter serial number and disclosure text, and no Location', async () => {
    const text = await textOf(await renderChargingReceiptPdf(document))

    expect(text).toContain('SIM-16, Zählernummer MID-4711')
    expect(text).toContain(
      'Die Energiemengen ergeben sich aus der Differenz zwischen End- und Anfangszählerstand des Zählers der Ladestation SIM-16 (Zählernummer MID-4711).',
    )
    expect(text.split('Die Energiemengen ergeben sich').length - 1).toBe(1)
  })

  it('words the disclosure text by the Metering Statement of the Station', async () => {
    const text = await textOf(
      await renderChargingReceiptPdf({
        ...document,
        stations: [
          { name: 'SIM-16', meterSerialNumber: null, meteringStatement: 'conformityAssessedMeter' },
        ],
      }),
    )

    expect(text).toContain('des konformitätsbewerteten Zählers (MID) der Ladestation SIM-16.')
    expect(text).toContain('Signierte Messdatensätze liegen nicht vor.')
  })

  it('holds no VAT, no tax number, no bank details, no payment block and no Customer Reference', async () => {
    await expectNoInvoiceContent(await renderChargingReceiptPdf(document))
  })
})

describe('the Cost Basis block', () => {
  it('names the Strompreispauschale with its year and value, in the words of the Jurisdiction', async () => {
    const text = await textOf(await renderChargingReceiptPdf(document))

    expect(text).toContain(
      'Kostenbasis: Strompreispauschale 2026, 0,34 EUR je kWh (BMF-Schreiben vom 11. November 2025, BStBl 2025 I S. 1929).',
    )
  })

  it('names the household supplier price and lists every price of the period with its valid-from day', async () => {
    const pdf = await renderChargingReceiptPdf(household)
    const text = await textOf(pdf)

    expect(text).toContain(
      'Kostenbasis: Strompreis des Haushalts. Der Preis je kWh wurde dem Stromliefervertrag des Haushalts entnommen und vom Aussteller erfasst. Der Vertrag ist dem Arbeitgeber auf Verlangen vorzulegen.',
    )
    expect(text).toContain('ab 01.07.2026: 0,3333 € je kWh')
    expect(text).toContain('ab 15.12.2026: 0,3555 € je kWh')
    expect(text).toContain('1.500,000 1.507,250 7,250 0,3333 € 2,42 €')
    expect(text).toContain('1.507,250 1.527,250 20,000 0,3555 € 7,11 €')
    expect(text).toContain('Gesamtbetrag 9,53 €')
    expect(text).not.toContain('Strompreispauschale')
    await expectNoInvoiceContent(pdf)
  })

  it('states quantities only, with no price column, no amount and no money total', async () => {
    const pdf = await renderChargingReceiptPdf(quantityOnly)
    const text = await textOf(pdf)

    expect(text).toContain(
      'Dieser Ladebeleg weist nur Energiemengen aus. Die Bewertung bleibt dem Arbeitgeber überlassen.',
    )
    expect(text).toContain('SIM-16 Testkarte Blau 1.500,000 1.507,250 7,250 20.12.2026')
    expect(text).toContain('Gesamtmenge 27,250 kWh')
    expect(text).not.toContain('Preis je kWh')
    expect(text).not.toContain('Betrag')
    expect(text).not.toContain('€')
    expect(text).not.toContain('Kostenbasis')
    await expectNoInvoiceContent(pdf)
  })

  it('is left out on the preview of a Draft whose statutory value is missing', async () => {
    const text = await textOf(
      await renderChargingReceiptPdf({
        ...document,
        number: null,
        issuedOn: null,
        lines: [],
        totalCents: null,
        costBasis: { method: 'strompreispauschale', statutory: null, householdPrices: [] },
      }),
    )

    expect(text).not.toContain('Kostenbasis')
  })
})

describe('a Charging Receipt over several calendar months', () => {
  const autumn: ChargingReceiptDocument = {
    ...document,
    period: { from: '2026-10-01', to: '2026-12-31' },
    lines: [
      {
        ...(document.lines[0] as (typeof document.lines)[0]),
        startedAt: new Date('2026-10-05T08:00:00Z'),
        endedAt: new Date('2026-10-05T09:00:00Z'),
      },
      ...document.lines,
    ],
    subtotals: [
      { month: '2026-10', quantityWh: 7250, amountCents: 247 },
      { month: '2026-12', quantityWh: 27_250, amountCents: 927 },
    ],
    totalCents: 1174,
  }

  it('shows a subtotal per calendar month, after the lines of the month', async () => {
    const text = await textOf(await renderChargingReceiptPdf(autumn))

    expect(text).toContain('Zwischensumme Oktober 2026 7,250 2,47 €')
    expect(text).toContain('Zwischensumme Dezember 2026 27,250 9,27 €')
    expect(text.indexOf('Zwischensumme Oktober 2026')).toBeLessThan(text.indexOf('11.12.2026'))
    expect(text.indexOf('Zwischensumme Dezember 2026')).toBeGreaterThan(text.indexOf('20.12.2026'))
    expect(text).toContain('Gesamtbetrag 11,74 €')
  })

  it('shows the subtotals as quantities alone with quantity only', async () => {
    const text = await textOf(
      await renderChargingReceiptPdf({
        ...autumn,
        lines: autumn.lines.map((line) => ({ ...line, unitPriceE4: null, amountCents: null })),
        subtotals: autumn.subtotals.map((subtotal) => ({ ...subtotal, amountCents: null })),
        totalCents: null,
        costBasis: { method: 'quantityOnly', statutory: null, householdPrices: [] },
      }),
    )

    expect(text).toContain('Zwischensumme Oktober 2026 7,250')
    expect(text).toContain('Zwischensumme Dezember 2026 27,250')
    expect(text).not.toContain('€')
  })

  it('shows none when the Receipt Period lies within one month', async () => {
    const text = await textOf(await renderChargingReceiptPdf(document))

    expect(text).not.toContain('Zwischensumme')
  })
})

describe('the preview of a Charging Receipt Draft', () => {
  it('is the real rendering with a watermark and without number and date', async () => {
    const text = await textOf(
      await renderChargingReceiptPdf({ ...document, number: null, issuedOn: null }),
    )

    expect(text).toContain('ENTWURF')
    expect(text).toContain('Ladebeleg')
    expect(text).not.toContain('Belegnummer')
    expect(text).not.toContain('Belegdatum')
    expect(text).toContain('Gesamtbetrag 9,27 €')
  })
})

describe('the sender block, the logo and the footer of a Charging Receipt', () => {
  it('shows the contact details and the footer text of the Operator, as on an Invoice', async () => {
    const text = await textOf(
      await renderChargingReceiptPdf({
        ...document,
        ...toCustomer,
        issuer: {
          ...document.issuer,
          nameLine2: 'Inh. Max Muster',
          email: 'info@example.test',
          phone: '+49 30 1234567',
          website: 'www.example.test',
          footerText: 'Ladepark Musterhof GmbH · Sitz Musterstadt · HRB 12345',
        },
      }),
    )

    expect(text).toContain('Inh. Max Muster')
    expect(text).toContain('Telefon: +49 30 1234567')
    expect(text).toContain('E-Mail: info@example.test')
    expect(text).toContain('www.example.test')
    expect(text).toContain('Ladepark Musterhof GmbH · Sitz Musterstadt · HRB 12345')
    expect(text).toContain('Seite 1 von 1')
  })

  it('prints the logo of the Operator', async () => {
    const without = await renderChargingReceiptPdf({ ...document, ...toCustomer })
    const withLogo = await renderChargingReceiptPdf({ ...document, ...toCustomer, logo })

    expect(without.includes('/Subtype /Image')).toBe(false)
    expect(withLogo.includes('/Subtype /Image')).toBe(true)
  })
})

describe('an English Charging Receipt', () => {
  it('has the English title, labels and number and date formats', async () => {
    const text = await textOf(await renderChargingReceiptPdf(english(document)))

    expect(text).toContain('Charging Receipt')
    expect(text).toContain('Receipt number LB-2027-0001')
    expect(text).toContain('Receipt date 20 Jan 2027')
    expect(text).toContain('Customer Number 10001')
    expect(text).toContain('Receipt Period 1 Dec 2026 – 31 Dec 2026')
    expect(text).toContain('Vehicle K-EM 1234 E')
    expect(text).toContain(
      'Issuer Ladepark Musterhof GmbH, Musterstraße 1, 12345 Musterstadt (Customer Number 10001)',
    )
    expect(text).toContain(
      '11 Dec 2026, 04:13 11 Dec 2026, 05:43 SIM-16 Testkarte Blau 1,500.000 1,507.250 7.250 €0.34 €2.47',
    )
    expect(text).toContain('Total quantity 27.250 kWh')
    expect(text).toContain('Total €9.27')
    expect(text).not.toContain('Ladebeleg')
  })

  it('has the English legal texts of the Jurisdiction', async () => {
    const text = await textOf(await renderChargingReceiptPdf(english(document)))

    expect(text).toContain(
      'This Charging Receipt is not an invoice within the meaning of § 14 UStG (German VAT Act). It shows no VAT and creates no payment claim.',
    )
    expect(text).toContain(
      'Cost basis: statutory flat electricity price (Strompreispauschale) 2026, 0.34 EUR per kWh (letter of the German Federal Ministry of Finance of 11 November 2025).',
    )
    expect(text).toContain(
      'The energy quantities are the difference between the end and start readings of the meter of Station SIM-16 (meter number MID-4711).',
    )
  })

  it('names the household supplier price and its prices in English', async () => {
    const pdf = await renderChargingReceiptPdf(english(household))
    const text = await textOf(pdf)

    expect(text).toContain(
      "Cost basis: the household's electricity price. The price per kWh was taken from the household's electricity supply contract and entered by the issuer. The contract is to be shown to the employer on request.",
    )
    expect(text).toContain('from 1 Jul 2026: €0.3333 per kWh')
    expect(text).toContain('from 15 Dec 2026: €0.3555 per kWh')
    await expectNoInvoiceContent(pdf)
  })

  it('states quantities only in English', async () => {
    const pdf = await renderChargingReceiptPdf(english(quantityOnly))
    const text = await textOf(pdf)

    expect(text).toContain(
      'This Charging Receipt states energy quantities only. Valuation is left to the employer.',
    )
    expect(text).not.toContain('Price per kWh')
    expect(text).not.toContain('€')
    await expectNoInvoiceContent(pdf)
  })

  it('shows the watermark and the subtotals in English', async () => {
    const text = await textOf(
      await renderChargingReceiptPdf({
        ...english(document),
        number: null,
        issuedOn: null,
        period: { from: '2026-11-01', to: '2026-12-31' },
        subtotals: [{ month: '2026-12', quantityWh: 27_250, amountCents: 927 }],
      }),
    )

    expect(text).toContain('DRAFT')
    expect(text).toContain('Subtotal December 2026 27.250 €9.27')
  })
})

describe('a Charging Receipt that replaces a withdrawn one', () => {
  const replacement: ChargingReceiptDocument = {
    ...document,
    number: 'LB-2027-0002',
    issuedOn: '2027-02-03',
    replaces: { number: 'LB-2027-0001', issuedOn: '2027-01-20' },
  }

  it('prints the replacement note with the number and date of the withdrawn one, and the Customer Number', async () => {
    const text = await textOf(await renderChargingReceiptPdf(replacement))

    expect(text).toContain('Ersetzt Ladebeleg Nr. LB-2027-0001 vom 20.01.2027.')
    expect(text).toContain('Belegnummer LB-2027-0002')
    expect(text).toContain('Kundennummer 10001')
  })

  it('prints the note in English on an English Charging Receipt', async () => {
    const text = await textOf(await renderChargingReceiptPdf(english(replacement)))

    expect(text).toContain('Replaces Charging Receipt no. LB-2027-0001 of 20 Jan 2027.')
    expect(text).not.toContain('Ersetzt')
  })

  it('prints the note on the preview of the Draft already', async () => {
    const text = await textOf(
      await renderChargingReceiptPdf({ ...replacement, number: null, issuedOn: null }),
    )

    expect(text).toContain('ENTWURF')
    expect(text).toContain('Ersetzt Ladebeleg Nr. LB-2027-0001 vom 20.01.2027.')
  })

  it('takes the note from the Jurisdiction', async () => {
    const text = await textOf(
      await renderChargingReceiptPdf({
        ...replacement,
        costBasis: { method: 'quantityOnly', statutory: null, householdPrices: [] },
        legal: chargingReceiptLegal(fictional, 'de'),
      }),
    )

    expect(text).toContain(
      fictional.chargingReceipt.replacementNote.de({ number: 'LB-2027-0001', date: '20.01.2027' }),
    )
    expect(text).not.toContain('Ersetzt Ladebeleg Nr.')
  })

  it('is printed on no Charging Receipt that replaces none', async () => {
    const text = await textOf(await renderChargingReceiptPdf(document))

    expect(text).not.toContain('Ersetzt')
  })
})

describe('a Charging Receipt under the fictional Jurisdiction', () => {
  it('takes its legal texts and its currency from that Jurisdiction', async () => {
    const [statutory] = fictional.statutoryCostBases
    if (!statutory) throw new Error('the fictional Jurisdiction has a statutory Cost Basis')
    const text = await textOf(
      await renderChargingReceiptPdf({
        ...document,
        costBasis: {
          method: statutory.code,
          statutory: { year: 2026, valueE4: 3400 },
          householdPrices: [],
        },
        legal: chargingReceiptLegal(fictional, 'de'),
      }),
    )

    expect(text).toContain(fictional.chargingReceipt.notAnInvoice.de)
    expect(text).toContain(statutory.text.de(2026, '0,34'))
    expect(text).not.toContain('§ 14 UStG')
    expect(text).not.toContain('BMF')
  })
})
