import { extractText, getMeta } from 'unpdf'
import { describe, expect, it } from 'vitest'
import { fictional } from '../../../test/support/fictional-jurisdiction.ts'
import { showsQrCode, textOf } from '../../../test/support/pdf.ts'
import { germany } from '../jurisdiction/germany.ts'
import {
  type InvoiceDocument,
  imageTypeOf,
  invoiceLegal,
  printsLogo,
  renderInvoicePdf,
} from './invoice-pdf.ts'
import { invoiceTexts } from './invoice-texts.ts'

const document: InvoiceDocument = {
  language: 'de',
  number: 'RE-2027-0001',
  issuedOn: '2027-03-01',
  cancels: null,
  period: { from: '2026-12-01', to: '2026-12-31' },
  timeZone: 'Europe/Berlin',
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
  logo: null,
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
  stations: [
    {
      name: 'SIM-16',
      meteringStatement: 'notStated',
      location: {
        name: 'Musterhof',
        street: 'Hofweg 3',
        postalCode: '12345',
        city: 'Musterstadt',
        country: 'DE',
      },
    },
  ],
  payment: { termDays: 14, dueOn: '2027-03-15', epcQrPayload: null },
  lines: [
    {
      startedAt: new Date('2026-12-11T03:13:16Z'),
      endedAt: new Date('2026-12-11T04:43:16Z'),
      stationName: 'SIM-16',
      evseId: null,
      evseNumber: null,
      label: 'Testkarte Blau',
      meterStartWh: 1_500_000,
      meterStopWh: 1_507_250,
      quantityWh: 7250,
      unitPriceE4: 4567,
      flatFeeCents: 0,
      amountCents: 331,
    },
    {
      startedAt: new Date('2026-12-31T22:30:00Z'),
      endedAt: new Date('2027-01-01T00:10:00Z'),
      stationName: 'SIM-16',
      evseId: null,
      evseNumber: null,
      label: '04F6E5D4C3B2A1',
      meterStartWh: 1_507_250,
      meterStopWh: 1_527_250,
      quantityWh: 20_000,
      unitPriceE4: 4500,
      flatFeeCents: 0,
      amountCents: 900,
    },
  ],
  totals: {
    grossCents: 1231,
    vatCents: 197,
    netCents: 1034,
    vatBreakdown: [
      { category: 'S', rateBasisPoints: 1900, grossCents: 1231, vatCents: 197, netCents: 1034 },
    ],
  },
  priceKind: 'gross',
  legal: invoiceLegal(germany, germany.taxRegimes[0], 'de'),
}

describe('the PDF of an issued Invoice', () => {
  it('is a PDF with its fonts embedded', async () => {
    const pdf = await renderInvoicePdf(document)

    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')
    expect(pdf.includes('/FontFile2')).toBe(true)
  })

  it('shows title, number, Invoice date, Billing Period and Customer Number', async () => {
    const text = await textOf(await renderInvoicePdf(document))

    expect(text).toContain('Rechnung')
    expect(text).toContain('Rechnungsnummer RE-2027-0001')
    expect(text).toContain('Rechnungsdatum 01.03.2027')
    expect(text).toContain('Abrechnungszeitraum 01.12.2026 – 31.12.2026')
    expect(text).toContain('Kundennummer 10001')
    expect(text).not.toContain('ENTWURF')
  })

  it('shows the Operator with its tax identifier, and the Customer', async () => {
    const text = await textOf(await renderInvoicePdf(document))

    expect(text).toContain('Ladepark Musterhof GmbH')
    expect(text).toContain('Musterstraße 1')
    expect(text).toContain('12345 Musterstadt')
    expect(text).toContain('Steuernummer: 12/345/67890')
    expect(text).toContain('Erika Mustermann')
    expect(text).toContain('Heidestraße 17')
    expect(text).toContain('51147 Köln')
  })

  it('numbers the lines and names below the Station its EVSE, by its public ID before its number', async () => {
    const [line, other] = document.lines
    if (!line || !other) throw new Error('the document has two lines')
    const text = await textOf(
      await renderInvoicePdf({
        ...document,
        lines: [
          { ...line, evseId: 'DE*821*E4050*1', evseNumber: 1 },
          { ...other, evseNumber: 2 },
          line,
        ],
      }),
    )

    expect(text).toContain('Pos. Beginn Ende')
    expect(text).toMatch(/ 1 11\.12\.2026,.* 2 31\.12\.2026,.* 3 11\.12\.2026,/s)
    expect(text).toContain('SIM-16 DE*821*E4050*1')
    expect(text).toContain('SIM-16 Ladepunkt 2')
    expect(text).not.toContain('Ladepunkt 1')
  })

  it('shows one line per Transaction, with times in the time zone of the instance', async () => {
    const text = await textOf(await renderInvoicePdf(document))

    expect(text).toContain(
      '11.12.2026, 04:13 11.12.2026, 05:43 SIM-16 Testkarte Blau 1.500,000 1.507,250 7,250 0,4567 € 3,31 €',
    )
    // The Transaction ends in the new year, local time.
    expect(text).toContain(
      '31.12.2026, 23:30 01.01.2027, 01:10 SIM-16 04F6E5D4C3B2A1 1.507,250 1.527,250 20,000 0,45 € 9,00 €',
    )
  })

  it('shows the totals: total (gross), included VAT, net', async () => {
    const text = await textOf(await renderInvoicePdf(document))

    expect(text).toContain('Gesamtbetrag (brutto) 12,31 €')
    expect(text).toContain('darin enthaltene Umsatzsteuer (19 %) 1,97 €')
    expect(text).toContain('Nettobetrag 10,34 €')
  })

  it('names the supply and says that the prices are gross', async () => {
    const text = await textOf(await renderInvoicePdf(document))

    expect(text).toContain('Lieferung von Ladestrom')
    expect(text).toContain('Preis je kWh (inkl. USt.)')
    expect(text).toContain('Betrag (inkl. USt.)')
  })

  it('prints the country of a party outside Germany', async () => {
    const abroad = { ...document, buyer: { ...document.buyer, country: 'AT' } }

    expect(await textOf(await renderInvoicePdf(abroad))).toContain('Österreich')
    expect(await textOf(await renderInvoicePdf(document))).not.toContain('Deutschland')
  })
})

describe('the flat fee column', () => {
  const [first, second] = document.lines as [
    InvoiceDocument['lines'][number],
    InvoiceDocument['lines'][number],
  ]

  it('is not printed while no line has a flat fee', async () => {
    const text = await textOf(await renderInvoicePdf(document))

    expect(text).not.toContain('Pauschale')
    expect(text).toContain('Preis je kWh (inkl. USt.) Betrag (inkl. USt.)')
  })

  it('is printed between unit price and amount where a line has a flat fee, and states the Price Kind', async () => {
    const withFee = {
      ...document,
      lines: [{ ...first, flatFeeCents: 150, amountCents: 481 }, second],
    }
    const text = await textOf(await renderInvoicePdf(withFee))

    expect(text).toContain('Preis je kWh (inkl. USt.) Pauschale (inkl. USt.) Betrag (inkl. USt.)')
    expect(text).toContain('1.500,000 1.507,250 7,250 0,4567 € 1,50 € 4,81 €')
    // A line without a flat fee leaves the column empty.
    expect(text).toContain('1.507,250 1.527,250 20,000 0,45 € 9,00 €')
  })

  it('stands beside readings and quantity under a Tariff with only a flat fee', async () => {
    const feeOnly = {
      ...document,
      lines: [{ ...first, unitPriceE4: 0, flatFeeCents: 500, amountCents: 500 }],
    }
    const text = await textOf(await renderInvoicePdf(feeOnly))

    expect(text).toContain(
      '11.12.2026, 04:13 11.12.2026, 05:43 SIM-16 Testkarte Blau 1.500,000 1.507,250 7,250 0,00 € 5,00 € 5,00 €',
    )
  })
})

describe('the preview of a Draft', () => {
  const draft = { ...document, number: null, issuedOn: null }

  it('is the same rendering with a watermark and no number', async () => {
    const text = await textOf(await renderInvoicePdf(draft))

    expect(text).toContain('ENTWURF')
    expect(text).not.toContain('RE-2027-0001')
    expect(text).not.toContain('Rechnungsnummer')
    expect(text).not.toContain('Rechnungsdatum')
    expect(text).toContain('Abrechnungszeitraum 01.12.2026 – 31.12.2026')
    expect(text).toContain('Gesamtbetrag (brutto) 12,31 €')
    expect(text).toContain('Testkarte Blau')
  })
})

/** A PNG of one pixel. */
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
)

describe('the sender block', () => {
  const filled: InvoiceDocument = {
    ...document,
    seller: {
      ...document.seller,
      name: 'Ladepark Musterhof',
      nameLine2: 'Inhaberin Erika Mustermann',
      taxIdentifiers: [
        { scheme: 'steuernummer', value: '12/345/67890' },
        { scheme: 'ustIdNr', value: 'DE123456789' },
      ],
      email: 'rechnung@ladepark.example',
      phone: '+49 30 1234567',
      website: 'www.ladepark.example',
    },
  }

  it('shows the second name line under the company name, then the address', async () => {
    const text = await textOf(await renderInvoicePdf(filled))

    expect(text).toContain(
      'Ladepark Musterhof Inhaberin Erika Mustermann Musterstraße 1 12345 Musterstadt',
    )
  })

  it('shows email, phone and website where they are filled', async () => {
    const text = await textOf(await renderInvoicePdf(filled))

    expect(text).toContain('E-Mail: rechnung@ladepark.example')
    expect(text).toContain('Telefon: +49 30 1234567')
    expect(text).toContain('www.ladepark.example')
  })

  it('shows neither label nor line for what is not filled', async () => {
    const text = await textOf(
      await renderInvoicePdf({ ...filled, seller: { ...filled.seller, phone: '', website: '' } }),
    )

    expect(text).toContain('E-Mail: rechnung@ladepark.example')
    expect(text).not.toContain('Telefon')
    expect(await textOf(await renderInvoicePdf(document))).not.toContain('E-Mail')
  })

  it('shows both tax identifiers when the Operator has both', async () => {
    const text = await textOf(await renderInvoicePdf(filled))

    expect(text).toContain('Steuernummer: 12/345/67890')
    expect(text).toContain('USt-IdNr.: DE123456789')
  })
})

describe('the logo', () => {
  it('is printed on the Invoice and on the preview of a Draft', async () => {
    const withLogo = { ...document, logo: { mediaType: 'image/png', data: png } }

    expect((await renderInvoicePdf(withLogo)).includes('/Subtype /Image')).toBe(true)
    expect(
      (await renderInvoicePdf({ ...withLogo, number: null, issuedOn: null })).includes(
        '/Subtype /Image',
      ),
    ).toBe(true)
  })

  it('is absent when the Operator has none', async () => {
    expect((await renderInvoicePdf(document)).includes('/Subtype /Image')).toBe(false)
  })

  it('is a PNG or a JPEG file, told by its first bytes', () => {
    expect(imageTypeOf(png)).toBe('image/png')
    expect(imageTypeOf(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe('image/jpeg')
    expect(imageTypeOf(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeUndefined()
    expect(imageTypeOf(Buffer.alloc(0))).toBeUndefined()
  })

  it('is refused when the layout cannot print it', async () => {
    expect(await printsLogo({ mediaType: 'image/png', data: png })).toBe(true)
    // The first bytes of a PNG and nothing behind them.
    expect(await printsLogo({ mediaType: 'image/png', data: png.subarray(0, 12) })).toBe(false)
  })
})

describe('the footer text', () => {
  const footerText =
    'Ladepark Musterhof GmbH · Sitz Musterstadt\nAmtsgericht Musterstadt HRB 1234 · Geschäftsführerin Erika Mustermann'
  const withFooter = { ...document, seller: { ...document.seller, footerText } }

  it('is printed with its line break, above the page number', async () => {
    const text = await textOf(await renderInvoicePdf(withFooter))

    expect(text).toContain(
      'Ladepark Musterhof GmbH · Sitz Musterstadt Amtsgericht Musterstadt HRB 1234 · Geschäftsführerin Erika Mustermann Seite 1 von 1',
    )
  })

  it('is printed on every page', async () => {
    const line = document.lines[0] as InvoiceDocument['lines'][number]
    const long = { ...withFooter, lines: Array.from({ length: 80 }, () => line) }

    const text = await textOf(await renderInvoicePdf(long))

    const pages = Number(/Seite 1 von (\d+)/.exec(text)?.[1])
    expect(pages).toBeGreaterThan(1)
    expect(text.split('Amtsgericht Musterstadt HRB 1234').length - 1).toBe(pages)
  })

  it('leaves the page number alone when there is none', async () => {
    expect(await textOf(await renderInvoicePdf(document))).toContain('Seite 1 von 1')
  })
})

describe('the header block', () => {
  it('shows the Customer Reference as "Ihr Zeichen" where the Customer has one', async () => {
    const withReference = {
      ...document,
      buyer: { ...document.buyer, customerReference: 'Kostenstelle 4711' },
    }

    expect(await textOf(await renderInvoicePdf(withReference))).toContain(
      'Ihr Zeichen Kostenstelle 4711',
    )
  })

  it('has no such row for a Customer without one', async () => {
    expect(await textOf(await renderInvoicePdf(document))).not.toContain('Ihr Zeichen')
  })
})

describe('a business Customer', () => {
  const business: InvoiceDocument = {
    ...document,
    buyer: {
      ...document.buyer,
      kind: 'business',
      name: 'Fuhrpark Beispiel GmbH',
      contactPerson: 'Petra Muster',
      taxIdentifiers: [{ scheme: 'ustIdNr', value: 'DE123456789' }],
    },
  }

  it('is addressed with its contact person under the company name', async () => {
    expect(await textOf(await renderInvoicePdf(business))).toMatch(
      /Fuhrpark Beispiel GmbH\s+Petra Muster\s+Heidestraße 17/,
    )
  })

  it("has its tax identifier in the header block, told apart from the Operator's", async () => {
    expect(await textOf(await renderInvoicePdf(business))).toContain(
      'USt-IdNr. (Kunde) DE123456789',
    )
  })

  it('has neither on an Invoice that froze none, as every Invoice issued before they were frozen', async () => {
    const text = await textOf(await renderInvoicePdf(document))

    expect(text).not.toContain('(Kunde)')
    expect(text).toMatch(/Erika Mustermann\s+Heidestraße 17/)
  })
})

describe('the Stations of an Invoice', () => {
  const [first, second] = document.lines as [
    InvoiceDocument['lines'][number],
    InvoiceDocument['lines'][number],
  ]
  const station = document.stations[0] as InvoiceDocument['stations'][number]

  it('are named once each, with the name and address of the Location', async () => {
    const text = await textOf(await renderInvoicePdf(document))

    expect(text).toContain('SIM-16: Musterhof, Hofweg 3, 12345 Musterstadt')
    // Both lines are of the one Station, and no line repeats its Location.
    expect(text.split('Musterhof,').length - 1).toBe(1)
    expect(text.split('Hofweg 3').length - 1).toBe(1)
  })

  it('names every Station where the lines are of two', async () => {
    const two: InvoiceDocument = {
      ...document,
      lines: [first, { ...second, stationName: 'SIM-17' }],
      stations: [
        station,
        {
          name: 'SIM-17',
          meteringStatement: 'notStated',
          location: {
            name: 'Parkhaus Nord',
            street: 'Nordring 9',
            postalCode: '1010',
            city: 'Wien',
            country: 'AT',
          },
        },
      ],
    }
    const text = await textOf(await renderInvoicePdf(two))

    expect(text).toContain('SIM-16: Musterhof, Hofweg 3, 12345 Musterstadt')
    expect(text).toContain('SIM-17: Parkhaus Nord, Nordring 9, 1010 Wien, Österreich')
    expect(text.split('Hofweg 3').length - 1).toBe(1)
    expect(text.split('Nordring 9').length - 1).toBe(1)
  })

  it('names a Station alone when CitrineOS holds no Location for it', async () => {
    const text = await textOf(
      await renderInvoicePdf({ ...document, stations: [{ ...station, location: null }] }),
    )

    expect(text).toContain('Ladestationen SIM-16')
    expect(text).not.toContain('SIM-16:')
  })

  it('prints for two Stations with different Metering Statements the name and the disclosure text of each', async () => {
    const two: InvoiceDocument = {
      ...document,
      lines: [first, { ...second, stationName: 'SIM-17' }],
      stations: [
        { ...station, meteringStatement: 'signedRecords' },
        {
          name: 'SIM-17',
          meteringStatement: 'conformityAssessedMeter',
          location: null,
        },
      ],
    }
    const text = await textOf(await renderInvoicePdf(two))

    expect(text).toContain(
      'SIM-16: Musterhof, Hofweg 3, 12345 Musterstadt ' +
        'Die Energiemengen ergeben sich aus der Differenz zwischen End- und Anfangszählerstand des Zählers der Ladestation SIM-16. Die Zählerstände wurden von der Ladestation elektronisch übermittelt und ohne manuelle Eingabe übernommen. Signierte Messdatensätze der Ladestation stellt der Betreiber auf Anfrage bereit. ' +
        'SIM-17 ' +
        'Die Energiemengen ergeben sich aus der Differenz zwischen End- und Anfangszählerstand des konformitätsbewerteten Zählers (MID) der Ladestation SIM-17. Die Zählerstände wurden von der Ladestation elektronisch übermittelt und ohne manuelle Eingabe übernommen. Signierte Messdatensätze liegen nicht vor.',
    )
    // Once per Station, however many lines it has.
    expect(text.split('Die Energiemengen ergeben sich').length - 1).toBe(2)
    expect(text.split('SIM-16:').length - 1).toBe(1)
    expect(text).not.toContain('Zählernummer')
  })
})

describe('the payment block', () => {
  const bank = {
    accountHolder: 'Ladepark Musterhof GmbH',
    iban: 'DE89370400440532013000',
    bic: 'COBADEFFXXX',
    bankName: 'Musterbank',
  }
  const withBank: InvoiceDocument = {
    ...document,
    seller: { ...document.seller, bank },
    payment: {
      ...document.payment,
      epcQrPayload:
        'BCD\n002\n1\nSCT\nCOBADEFFXXX\nLadepark Musterhof GmbH\nDE89370400440532013000\nEUR12.31\n\n\nRE-2027-0001',
    },
  }

  it('says by when to pay', async () => {
    expect(await textOf(await renderInvoicePdf(document))).toContain(
      'Zahlbar bis zum 15.03.2027 ohne Abzug.',
    )
  })

  it('says "payable immediately" for a term of 0 days', async () => {
    const text = await textOf(
      await renderInvoicePdf({
        ...document,
        payment: { termDays: 0, dueOn: '2027-03-01', epcQrPayload: null },
      }),
    )

    expect(text).toContain('Zahlbar sofort ohne Abzug.')
    expect(text).not.toContain('Zahlbar bis')
  })

  it('names the Invoice number as the payment reference', async () => {
    expect(await textOf(await renderInvoicePdf(document))).toContain(
      'Verwendungszweck RE-2027-0001',
    )
  })

  it('prints the bank details where an IBAN is stored', async () => {
    const text = await textOf(await renderInvoicePdf(withBank))

    expect(text).toContain('Kontoinhaber Ladepark Musterhof GmbH')
    expect(text).toContain('IBAN DE89 3704 0044 0532 0130 00')
    expect(text).toContain('BIC COBADEFFXXX')
    expect(text).toContain('Bank Musterbank')
  })

  it('leaves out BIC and bank name where they are not stored', async () => {
    const text = await textOf(
      await renderInvoicePdf({
        ...withBank,
        seller: { ...withBank.seller, bank: { ...bank, bic: '', bankName: '' } },
      }),
    )

    expect(text).toContain('IBAN DE89 3704 0044 0532 0130 00')
    expect(text).not.toContain('BIC')
    expect(text).not.toContain('Bank ')
  })

  it('prints no bank details without an IBAN', async () => {
    const text = await textOf(await renderInvoicePdf(document))

    expect(text).not.toContain('IBAN')
    expect(text).not.toContain('Kontoinhaber')
    expect(text).toContain('Zahlbar bis zum 15.03.2027 ohne Abzug.')
  })

  it('prints the QR code where it has a payload, and none otherwise', async () => {
    const withCode = await renderInvoicePdf(withBank)
    const withoutCode = await renderInvoicePdf({
      ...withBank,
      payment: { ...withBank.payment, epcQrPayload: null },
    })

    expect(showsQrCode(withCode)).toBe(true)
    expect(showsQrCode(withoutCode)).toBe(false)
    expect(await textOf(withCode)).toContain('QR-Code')
    expect(await textOf(withoutCode)).not.toContain('QR-Code')
  })

  it('states the due date on the preview of a Draft, which has no date, number or QR code yet', async () => {
    const text = await textOf(
      await renderInvoicePdf({
        ...withBank,
        number: null,
        issuedOn: null,
        payment: { termDays: 14, dueOn: '2027-01-08', epcQrPayload: null },
      }),
    )

    expect(text).toContain('Zahlbar bis zum 08.01.2027 ohne Abzug.')
    expect(text).not.toContain('innerhalb')
    expect(text).toContain('IBAN DE89 3704 0044 0532 0130 00')
    expect(text).not.toContain('Verwendungszweck')
  })
})

describe('an Invoice of several pages', () => {
  const line = document.lines[0] as InvoiceDocument['lines'][number]
  const long = {
    ...document,
    seller: {
      ...document.seller,
      bank: {
        accountHolder: 'Ladepark Musterhof GmbH',
        iban: 'DE89370400440532013000',
        bic: '',
        bankName: '',
      },
    },
    lines: Array.from({ length: 150 }, () => line),
  }
  const pagesOf = async (pdf: Buffer) =>
    (await extractText(new Uint8Array(pdf), { mergePages: false })).text.map((page) =>
      page.replace(/\s+/g, ' '),
    )

  it('numbers its pages', async () => {
    const pages = await pagesOf(await renderInvoicePdf(long))

    expect(pages.length).toBeGreaterThan(2)
    for (const [index, page] of pages.entries())
      expect(page).toContain(`Seite ${index + 1} von ${pages.length}`)
  })

  it('continues the line table with its header row', async () => {
    const pages = await pagesOf(await renderInvoicePdf(long))

    const withLines = pages.filter((page) => page.includes('Testkarte Blau'))
    expect(withLines.length).toBeGreaterThan(2)
    for (const page of withLines) expect(page).toContain('Beginn Ende Ladestation Autorisierung')
    expect(pages.join(' ').split('Testkarte Blau').length - 1).toBe(150)
  })

  it('keeps totals, payment block and Stations, each once', async () => {
    const text = (await pagesOf(await renderInvoicePdf(long))).join(' ')

    for (const once of [
      'Gesamtbetrag (brutto)',
      'Zahlbar bis zum 15.03.2027 ohne Abzug.',
      'IBAN DE89 3704 0044 0532 0130 00',
      'SIM-16: Musterhof, Hofweg 3, 12345 Musterstadt',
    ])
      expect(text.split(once).length - 1).toBe(1)
  })
})

describe('an Invoice with two VAT rates', () => {
  const twoRates: InvoiceDocument = {
    ...document,
    totals: {
      grossCents: 1231,
      vatCents: 170,
      netCents: 1061,
      vatBreakdown: [
        { category: 'S', rateBasisPoints: 700, grossCents: 331, vatCents: 22, netCents: 309 },
        { category: 'S', rateBasisPoints: 1900, grossCents: 900, vatCents: 144, netCents: 756 },
      ],
    },
  }

  it('shows one VAT block per rate: its share of the total, the VAT in it and the net amount', async () => {
    const text = await textOf(await renderInvoicePdf(twoRates))

    expect(text).toContain(
      'Gesamtbetrag (brutto) 12,31 € ' +
        'davon zu 7 % (brutto) 3,31 € darin enthaltene Umsatzsteuer (7 %) 0,22 € Nettobetrag zu 7 % 3,09 € ' +
        'davon zu 19 % (brutto) 9,00 € darin enthaltene Umsatzsteuer (19 %) 1,44 € Nettobetrag zu 19 % 7,56 €',
    )
  })
})

describe('the Invoice of a Kleinunternehmer', () => {
  const kleinunternehmer = germany.taxRegimes.find(({ code }) => code === 'kleinunternehmer')
  if (!kleinunternehmer) throw new Error('Germany has no Kleinunternehmer regime')
  const withoutVat: InvoiceDocument = {
    ...document,
    lines: document.lines.map((line) => ({ ...line, flatFeeCents: 100 })),
    totals: { grossCents: 1231, vatCents: 0, netCents: 1231, vatBreakdown: [] },
    legal: invoiceLegal(germany, kleinunternehmer, 'de'),
  }
  const rendered = async () => textOf(await renderInvoicePdf(withoutVat))

  it('shows one total', async () => {
    const text = await rendered()

    expect(text).toContain('Gesamtbetrag 12,31 €')
    expect(text.split('12,31 €').length - 1).toBe(1)
  })

  it('carries the § 19 notice in the German wording', async () => {
    expect(await rendered()).toContain('Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.')
  })

  it('holds no rate and no tax amount anywhere', async () => {
    const text = (await rendered()).replace(
      'Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.',
      '',
    )

    expect(text).not.toContain('%')
    expect(text).not.toMatch(/Umsatzsteuer|USt\.|MwSt|Mehrwertsteuer|brutto|netto/i)
    // The headers of the money columns state no Price Kind.
    expect(text).toContain('Preis je kWh Pauschale Betrag')
  })

  it('holds the reduced mandatory content: both parties, the tax identifier, date, quantity and type', async () => {
    const text = await rendered()

    expect(text).toContain('Ladepark Musterhof GmbH')
    expect(text).toContain('Steuernummer: 12/345/67890')
    expect(text).toContain('Erika Mustermann')
    expect(text).toContain('Rechnungsdatum 01.03.2027')
    expect(text).toContain('Lieferung von Ladestrom')
    expect(text).toContain('7,250')
  })

  it('carries no such notice under regular VAT', async () => {
    expect(await textOf(await renderInvoicePdf(document))).not.toContain('§ 19')
  })
})

describe('an Invoice under the fictional Jurisdiction', () => {
  const [standard, levyFree] = fictional.taxRegimes
  const abroad: InvoiceDocument = {
    ...document,
    seller: { ...document.seller, taxIdentifiers: [{ scheme: 'registryNumber', value: 'R-4711' }] },
    totals: {
      grossCents: 1231,
      vatCents: 137,
      netCents: 1094,
      vatBreakdown: [
        { category: 'S', rateBasisPoints: 1250, grossCents: 1231, vatCents: 137, netCents: 1094 },
      ],
    },
    legal: invoiceLegal(fictional, standard, 'de'),
  }

  it('is written in its currency, with its rate and its tax identifier', async () => {
    const text = await textOf(await renderInvoicePdf(abroad))

    expect(text).toContain('Gesamtbetrag (brutto) 12,31 XTS')
    expect(text).toContain('darin enthaltene Umsatzsteuer (12,5 %) 1,37 XTS')
    expect(text).toContain('Registernummer: R-4711')
    expect(text).not.toContain('€')
  })

  it('prints the country of a party in Germany, which is abroad there', async () => {
    expect(await textOf(await renderInvoicePdf(abroad))).toContain('Deutschland')
  })

  it('words the disclosure text and the notice of its Tax Regime its own way', async () => {
    const text = await textOf(
      await renderInvoicePdf({
        ...abroad,
        totals: { grossCents: 1231, vatCents: 0, netCents: 1231, vatBreakdown: [] },
        legal: invoiceLegal(fictional, levyFree ?? standard, 'de'),
      }),
    )

    expect(text).toContain('Die Mengen stammen vom Zähler der Ladestation SIM-16 in Testland.')
    expect(text).toContain('Abgabenfrei nach Artikel 7 des Abgabengesetzes von Testland.')
    expect(text).not.toContain('UStG')
    expect(text).not.toContain('%')
  })
})

describe('the PDF of a Cancellation Invoice', () => {
  const [first, second] = document.lines as [
    InvoiceDocument['lines'][number],
    InvoiceDocument['lines'][number],
  ]
  /** The Cancellation Invoice of the Invoice above, which had bank details and a QR code. */
  const cancellation: InvoiceDocument = {
    ...document,
    number: 'RE-2027-0002',
    issuedOn: '2027-03-20',
    cancels: { number: 'RE-2027-0001', issuedOn: '2027-03-01' },
    seller: {
      ...document.seller,
      bank: {
        accountHolder: 'Ladepark Musterhof GmbH',
        iban: 'DE89370400440532013000',
        bic: 'COBADEFFXXX',
        bankName: 'Musterbank',
      },
    },
    buyer: { ...document.buyer, customerReference: 'Kostenstelle 4711' },
    payment: {
      ...document.payment,
      epcQrPayload:
        'BCD\n002\n1\nSCT\nCOBADEFFXXX\nLadepark Musterhof GmbH\nDE89370400440532013000\nEUR12.31\n\n\nRE-2027-0001',
    },
    lines: [
      { ...first, amountCents: -331 },
      { ...second, amountCents: -900 },
    ],
    totals: {
      grossCents: -1231,
      vatCents: -197,
      netCents: -1034,
      vatBreakdown: [
        {
          category: 'S',
          rateBasisPoints: 1900,
          grossCents: -1231,
          vatCents: -197,
          netCents: -1034,
        },
      ],
    },
  }

  it('is titled "Stornorechnung" and has its own number and date', async () => {
    const pdf = await renderInvoicePdf(cancellation)
    const text = await textOf(pdf)

    expect(text).toContain('Stornorechnung')
    expect(text).toContain('Rechnungsnummer RE-2027-0002')
    expect(text).toContain('Rechnungsdatum 20.03.2027')
    expect(text).not.toContain('ENTWURF')
    const { info } = await getMeta(new Uint8Array(pdf))
    expect(info.Title).toBe('Stornorechnung RE-2027-0002')
  })

  it('names number and date of the Invoice it cancels, in the wording of the Jurisdiction', async () => {
    expect(await textOf(await renderInvoicePdf(cancellation))).toContain(
      'Stornorechnung zur Rechnung Nr. RE-2027-0001 vom 01.03.2027. Sie hebt die genannte Rechnung vollständig auf.',
    )
  })

  it('repeats the lines with negated amounts and the totals with theirs', async () => {
    const text = await textOf(await renderInvoicePdf(cancellation))

    expect(text).toContain(
      '11.12.2026, 04:13 11.12.2026, 05:43 SIM-16 Testkarte Blau 1.500,000 1.507,250 7,250 0,4567 € -3,31 €',
    )
    expect(text).toContain(
      '31.12.2026, 23:30 01.01.2027, 01:10 SIM-16 04F6E5D4C3B2A1 1.507,250 1.527,250 20,000 0,45 € -9,00 €',
    )
    expect(text).toContain('Gesamtbetrag (brutto) -12,31 €')
    expect(text).toContain('darin enthaltene Umsatzsteuer (19 %) -1,97 €')
    expect(text).toContain('Nettobetrag -10,34 €')
  })

  it('negates a flat fee in its column', async () => {
    const withFee = {
      ...cancellation,
      lines: [{ ...first, flatFeeCents: -150, amountCents: -481 }, second],
    }
    const text = await textOf(await renderInvoicePdf(withFee))

    expect(text).toContain('Pauschale (inkl. USt.)')
    expect(text).toContain('1.500,000 1.507,250 7,250 0,4567 € -1,50 € -4,81 €')
  })

  it('repeats what the Invoice froze: parties, Customer Number, Customer Reference, Billing Period, Stations', async () => {
    const text = await textOf(await renderInvoicePdf(cancellation))

    expect(text).toContain('Ladepark Musterhof GmbH')
    expect(text).toContain('Steuernummer: 12/345/67890')
    expect(text).toContain('Erika Mustermann')
    expect(text).toContain('Heidestraße 17')
    expect(text).toContain('Kundennummer 10001')
    expect(text).toContain('Ihr Zeichen Kostenstelle 4711')
    expect(text).toContain('Abrechnungszeitraum 01.12.2026 – 31.12.2026')
    expect(text).toContain('SIM-16: Musterhof, Hofweg 3, 12345 Musterstadt')
    expect(text).toContain(
      'Die Energiemengen ergeben sich aus der Differenz zwischen End- und Anfangszählerstand des Zählers der Ladestation SIM-16.',
    )
    expect(text).toContain('Preis je kWh (inkl. USt.)')
  })

  it('repeats the Station of an Invoice issued before the disclosure text was printed without one', async () => {
    const [station] = document.stations
    const before = {
      ...cancellation,
      // As such an Invoice froze it: name and Location, nothing else.
      stations: [{ name: station?.name, location: station?.location }],
    } as unknown as InvoiceDocument
    const text = await textOf(await renderInvoicePdf(before))

    expect(text).toContain('SIM-16: Musterhof, Hofweg 3, 12345 Musterstadt')
    expect(text).not.toContain('Energiemengen')
    expect(text).not.toContain('undefined')
    expect(text).not.toContain('Zählernummer')
  })

  it('prints no payment block: no term, no bank details, no payment reference, no QR code', async () => {
    const pdf = await renderInvoicePdf(cancellation)
    const text = await textOf(pdf)

    for (const absent of ['Zahlung', 'Zahlbar', 'IBAN', 'Kontoinhaber', 'Verwendungszweck', 'QR'])
      expect(text).not.toContain(absent)
    expect(showsQrCode(pdf)).toBe(false)
  })

  it('never says "Gutschrift"', async () => {
    expect(await textOf(await renderInvoicePdf(cancellation))).not.toMatch(/gutschrift/i)
  })
})

describe('an Invoice with net prices', () => {
  const net: InvoiceDocument = {
    ...document,
    priceKind: 'net',
    lines: document.lines.map((line) => ({ ...line, flatFeeCents: 100 })),
    // 19 % of 12.31 is 2.3389.
    totals: {
      grossCents: 1465,
      vatCents: 234,
      netCents: 1231,
      vatBreakdown: [
        { category: 'S', rateBasisPoints: 1900, grossCents: 1465, vatCents: 234, netCents: 1231 },
      ],
    },
  }

  it('states the Price Kind in the headers of unit price, flat fee and amount', async () => {
    const text = await textOf(await renderInvoicePdf(net))

    expect(text).toContain('Preis je kWh (exkl. USt.) Pauschale (exkl. USt.) Betrag (exkl. USt.)')
    expect(text).not.toContain('inkl. USt.')
  })

  it('shows the totals in the order of derivation: net sum, plus VAT, total (gross)', async () => {
    const text = await textOf(await renderInvoicePdf(net))

    expect(text).toContain(
      'Summe (netto) 12,31 € zuzüglich Umsatzsteuer (19 %) 2,34 € Gesamtbetrag (brutto) 14,65 €',
    )
    expect(text).not.toContain('darin enthaltene')
  })

  it('shows one VAT block per rate between the net sum and the total', async () => {
    const twoRates: InvoiceDocument = {
      ...net,
      totals: {
        grossCents: 1425,
        vatCents: 194,
        netCents: 1231,
        vatBreakdown: [
          { category: 'S', rateBasisPoints: 700, grossCents: 354, vatCents: 23, netCents: 331 },
          { category: 'S', rateBasisPoints: 1900, grossCents: 1071, vatCents: 171, netCents: 900 },
        ],
      },
    }
    const text = await textOf(await renderInvoicePdf(twoRates))

    expect(text).toContain(
      'Summe (netto) 12,31 € ' +
        'davon zu 7 % (netto) 3,31 € zuzüglich Umsatzsteuer (7 %) 0,23 € ' +
        'davon zu 19 % (netto) 9,00 € zuzüglich Umsatzsteuer (19 %) 1,71 € ' +
        'Gesamtbetrag (brutto) 14,25 €',
    )
  })

  it('leaves an Invoice with gross prices as it is: total (gross), included VAT, net', async () => {
    const text = await textOf(await renderInvoicePdf(document))

    expect(text).toContain(
      'Gesamtbetrag (brutto) 12,31 € darin enthaltene Umsatzsteuer (19 %) 1,97 € Nettobetrag 10,34 €',
    )
    expect(text).not.toContain('exkl. USt.')
    expect(text).not.toContain('zuzüglich')
  })

  it('has no effect under a Tax Regime without VAT: one total, and headers without a Price Kind', async () => {
    const kleinunternehmer = germany.taxRegimes.find(({ code }) => code === 'kleinunternehmer')
    if (!kleinunternehmer) throw new Error('Germany has no Kleinunternehmer regime')
    const text = await textOf(
      await renderInvoicePdf({
        ...net,
        totals: { grossCents: 1231, vatCents: 0, netCents: 1231, vatBreakdown: [] },
        legal: invoiceLegal(germany, kleinunternehmer, 'de'),
      }),
    )

    expect(text).toContain('Preis je kWh Pauschale Betrag')
    expect(text).toContain('Gesamtbetrag 12,31 €')
    expect(text).not.toMatch(/USt\.|brutto|netto/i)
  })
})

/** What no English document holds: the German texts of the layout and of the law. */
const germanTexts = [
  'Rechnung',
  'Kundennummer',
  'Ihr Zeichen',
  'Abrechnungszeitraum',
  'Lieferung',
  'Beginn',
  'Ende',
  'Ladestation',
  'Autorisierung',
  'Zähler',
  'Menge',
  'Preis',
  'Pauschale',
  'Betrag',
  'Umsatzsteuer',
  'USt.',
  'Zahl',
  'Kontoinhaber',
  'Verwendungszweck',
  'Seite',
  'Telefon',
  'E-Mail',
  'ENTWURF',
  'Österreich',
]

describe('an English Invoice', () => {
  const english: InvoiceDocument = {
    ...document,
    language: 'en',
    seller: {
      ...document.seller,
      email: 'billing@musterhof.example',
      phone: '+49 30 1234567',
      bank: {
        accountHolder: 'Ladepark Musterhof GmbH',
        iban: 'DE89370400440532013000',
        bic: 'COBADEFFXXX',
        bankName: 'Musterbank',
      },
      // The footer text of the language of the document, as Issue froze it.
      footerText: 'Registered office: Musterstadt, register court Musterstadt HRB 1234',
    },
    buyer: {
      ...document.buyer,
      name: 'Alpenhof Betriebs GmbH',
      country: 'AT',
      customerReference: 'Kostenstelle 4711',
    },
    stations: [
      {
        name: 'SIM-16',
        meteringStatement: 'conformityAssessedMeter',
        location: {
          name: 'Musterhof',
          street: 'Hofweg 3',
          postalCode: '12345',
          city: 'Musterstadt',
          country: 'DE',
        },
      },
    ],
    payment: {
      termDays: 14,
      dueOn: '2027-03-15',
      epcQrPayload:
        'BCD\n002\n1\nSCT\nCOBADEFFXXX\nLadepark Musterhof GmbH\nDE89370400440532013000\nEUR12.31\n\n\nRE-2027-0001',
    },
    legal: invoiceLegal(germany, germany.taxRegimes[0], 'en'),
  }
  const rendered = async (invoice = english) => textOf(await renderInvoicePdf(invoice))

  it('shows title, number, Invoice date, Billing Period, Customer Number and Customer Reference', async () => {
    const pdf = await renderInvoicePdf(english)
    const text = await textOf(pdf)

    expect(text).toContain('Invoice number RE-2027-0001')
    expect(text).toContain('Invoice date 1 Mar 2027')
    expect(text).toContain('Customer Number 10001')
    expect(text).toContain('Your reference Kostenstelle 4711')
    expect(text).toContain('Billing Period 1 Dec 2026 – 31 Dec 2026')
    expect(text).toContain(
      'Supply of charging current. The Billing Period is the period of supply.',
    )
    const { info } = await getMeta(new Uint8Array(pdf))
    expect(info.Title).toBe('Invoice RE-2027-0001')
  })

  it('heads the columns in English and states the Price Kind', async () => {
    const text = await rendered({
      ...english,
      lines: english.lines.map((line) => ({ ...line, flatFeeCents: 150 })),
    })

    // A header wraps within its column: compared without the white space.
    expect(text.replace(/ /g, '')).toContain(
      [
        'Start',
        'End',
        'Station',
        'Authorization',
        'Reading (kWh)',
        'Start / End',
        'Quantity (kWh)',
        'Price per kWh (incl. VAT)',
        'Flat fee (incl. VAT)',
        'Amount (incl. VAT)',
      ]
        .join('')
        .replace(/ /g, ''),
    )
  })

  it.each(['de', 'en'] as const)('breaks no word of a header, in %s', async (language) => {
    const text = await rendered({
      ...english,
      language,
      legal: invoiceLegal(germany, germany.taxRegimes[0], language),
      lines: english.lines.map((line) => ({ ...line, flatFeeCents: 150 })),
    })

    const { columns } = invoiceTexts[language]
    for (const header of [
      columns.meterReadings,
      columns.startAndEnd,
      columns.quantity,
      columns.gross(columns.unitPrice),
      columns.gross(columns.flatFee),
      columns.gross(columns.amount),
    ])
      expect(text).toContain(header.replace(/\s/g, ' '))
  })

  it('writes times, quantities and money the English way, and the Label as it is', async () => {
    const text = await rendered()

    expect(text).toContain(
      '11 Dec 2026, 04:13 11 Dec 2026, 05:43 SIM-16 Testkarte Blau 1,500.000 1,507.250 7.250 €0.4567 €3.31',
    )
    expect(text).toContain(
      '31 Dec 2026, 23:30 1 Jan 2027, 01:10 SIM-16 04F6E5D4C3B2A1 1,507.250 1,527.250 20.000 €0.45 €9.00',
    )
  })

  it('shows the totals: total (gross), included VAT, net', async () => {
    const text = await rendered()

    expect(text).toContain('Total (gross) €12.31')
    expect(text).toContain('VAT included (19%) €1.97')
    expect(text).toContain('Net amount €10.34')
  })

  it('shows one VAT block per rate where it has two', async () => {
    const text = await rendered({
      ...english,
      totals: {
        grossCents: 1231,
        vatCents: 149,
        netCents: 1082,
        vatBreakdown: [
          { category: 'S', rateBasisPoints: 1900, grossCents: 331, vatCents: 53, netCents: 278 },
          { category: 'S', rateBasisPoints: 1200, grossCents: 900, vatCents: 96, netCents: 804 },
        ],
      },
    })

    expect(text).toContain('of which at 19% (gross) €3.31')
    expect(text).toContain('VAT included (19%) €0.53')
    expect(text).toContain('Net amount at 19% €2.78')
    expect(text).toContain('of which at 12% (gross) €9.00')
  })

  it('has the payment block: due date, bank details, payment reference and QR code', async () => {
    const pdf = await renderInvoicePdf(english)
    const text = await textOf(pdf)

    expect(text).toContain('Payment Payable by 15 Mar 2027 without deduction.')
    expect(text).toContain('Account holder Ladepark Musterhof GmbH')
    expect(text).toContain('IBAN DE89 3704 0044 0532 0130 00')
    expect(text).toContain('BIC COBADEFFXXX')
    expect(text).toContain('Bank Musterbank')
    expect(text).toContain('Payment reference RE-2027-0001')
    expect(text).toContain('Pay by QR code')
    expect(showsQrCode(pdf)).toBe(true)
  })

  it('says "payable immediately" for a term of 0 days', async () => {
    const text = await rendered({
      ...english,
      payment: { termDays: 0, dueOn: '2027-03-01', epcQrPayload: null },
    })

    expect(text).toContain('Payable immediately without deduction.')
  })

  it('labels the sender block and names a country abroad in English', async () => {
    const text = await rendered()

    expect(text).toContain('Phone: +49 30 1234567')
    expect(text).toContain('Email: billing@musterhof.example')
    expect(text).toContain('Steuernummer (tax number): 12/345/67890')
    expect(text).toContain('51147 Köln Austria')
  })

  it('names the Stations with the English disclosure text of the Jurisdiction', async () => {
    const text = await rendered()

    expect(text).toContain('Stations SIM-16: Musterhof, Hofweg 3, 12345 Musterstadt')
    expect(text).toContain(
      'The energy quantities are the difference between the end and start readings of the conformity-assessed meter (MID) of Station SIM-16. The readings were transmitted electronically by the Station and taken over without manual entry. Signed measurement records are not available.',
    )
  })

  it('prints the footer text it was given and numbers its pages in English', async () => {
    const text = await rendered()

    expect(text).toContain(
      'Registered office: Musterstadt, register court Musterstadt HRB 1234 Page 1 of 1',
    )
  })

  it('holds no German text of the layout or of the law', async () => {
    const text = await rendered({
      ...english,
      lines: english.lines.map((line) => ({ ...line, flatFeeCents: 150 })),
    })

    // The name of the tax identifier is the Jurisdiction's own, explained in English.
    const withoutIdentifier = text.replace('Steuernummer (tax number)', '')
    for (const german of germanTexts) expect(withoutIdentifier).not.toContain(german)
  })

  it('carries the § 19 notice in the English wording, and one total', async () => {
    const kleinunternehmer = germany.taxRegimes.find(({ code }) => code === 'kleinunternehmer')
    if (!kleinunternehmer) throw new Error('Germany has no Kleinunternehmer regime')
    const text = await rendered({
      ...english,
      totals: { grossCents: 1231, vatCents: 0, netCents: 1231, vatBreakdown: [] },
      legal: invoiceLegal(germany, kleinunternehmer, 'en'),
    })

    expect(text).toContain(
      'No VAT is charged, in accordance with § 19 UStG (German small-business exemption).',
    )
    expect(text).toContain('Total €12.31')
    expect(text).toContain('Price per kWh Amount')
    expect(text).not.toContain('gross')
    expect(text).not.toContain('incl. VAT')
    expect(text).not.toContain('%')
  })

  it('is previewed as a Draft with an English watermark and the due date', async () => {
    const text = await rendered({
      ...english,
      number: null,
      issuedOn: null,
      payment: { termDays: 14, dueOn: '2027-01-08', epcQrPayload: null },
    })

    expect(text).toContain('DRAFT')
    expect(text).toContain('Payable by 8 Jan 2027 without deduction.')
    expect(text).not.toContain('Invoice number')
    expect(text).not.toContain('ENTWURF')
  })

  it('is written the same under the fictional Jurisdiction, in its currency', async () => {
    const [standard] = fictional.taxRegimes
    const text = await rendered({
      ...english,
      legal: invoiceLegal(fictional, standard, 'en'),
    })

    expect(text).toContain('Total (gross) XTS 12.31')
    // Germany is abroad there.
    expect(text).toContain('12345 Musterstadt Germany')
    expect(text).not.toContain('€')
  })
})

describe('an English Cancellation Invoice', () => {
  const cancellation: InvoiceDocument = {
    ...document,
    language: 'en',
    number: 'RE-2027-0002',
    issuedOn: '2027-03-20',
    cancels: { number: 'RE-2027-0001', issuedOn: '2027-03-01' },
    seller: {
      ...document.seller,
      bank: {
        accountHolder: 'Ladepark Musterhof GmbH',
        iban: 'DE89370400440532013000',
        bic: '',
        bankName: '',
      },
    },
    lines: document.lines.map((line) => ({
      ...line,
      flatFeeCents: -150,
      amountCents: -line.amountCents,
    })),
    totals: {
      grossCents: -1231,
      vatCents: -197,
      netCents: -1034,
      vatBreakdown: [
        {
          category: 'S',
          rateBasisPoints: 1900,
          grossCents: -1231,
          vatCents: -197,
          netCents: -1034,
        },
      ],
    },
    legal: invoiceLegal(germany, germany.taxRegimes[0], 'en'),
  }

  it('is titled "Cancellation Invoice" and has its own number and date', async () => {
    const pdf = await renderInvoicePdf(cancellation)
    const text = await textOf(pdf)

    expect(text).toContain('Cancellation Invoice Invoice number RE-2027-0002')
    expect(text).toContain('Invoice date 20 Mar 2027')
    const { info } = await getMeta(new Uint8Array(pdf))
    expect(info.Title).toBe('Cancellation Invoice RE-2027-0002')
  })

  it('names number and date of the Invoice it cancels, in the English wording of the Jurisdiction', async () => {
    expect(await textOf(await renderInvoicePdf(cancellation))).toContain(
      'Cancellation Invoice for Invoice no. RE-2027-0001 of 1 Mar 2027. It cancels that Invoice in full.',
    )
  })

  it('repeats the lines with negated amounts and the totals with theirs', async () => {
    const text = await textOf(await renderInvoicePdf(cancellation))

    expect(text).toContain('7.250 €0.4567 -€1.50 -€3.31')
    expect(text).toContain('Total (gross) -€12.31')
    expect(text).toContain('VAT included (19%) -€1.97')
    expect(text).toContain('Net amount -€10.34')
  })

  it('prints no payment block and no German text', async () => {
    const pdf = await renderInvoicePdf(cancellation)
    const text = (await textOf(pdf)).replace('Steuernummer (tax number)', '')

    expect(text).not.toContain('Payment')
    expect(text).not.toContain('Payable')
    expect(text).not.toContain('IBAN')
    expect(showsQrCode(pdf)).toBe(false)
    for (const german of ['Storno', ...germanTexts]) expect(text).not.toContain(german)
  })
})

describe('an English Invoice with net prices', () => {
  const net: InvoiceDocument = {
    ...document,
    language: 'en',
    priceKind: 'net',
    lines: document.lines.map((line) => ({ ...line, flatFeeCents: 100 })),
    totals: {
      grossCents: 1425,
      vatCents: 194,
      netCents: 1231,
      vatBreakdown: [
        { category: 'S', rateBasisPoints: 700, grossCents: 354, vatCents: 23, netCents: 331 },
        { category: 'S', rateBasisPoints: 1900, grossCents: 1071, vatCents: 171, netCents: 900 },
      ],
    },
    legal: invoiceLegal(germany, germany.taxRegimes[0], 'en'),
  }

  it('states the Price Kind in the column headers', async () => {
    const text = await textOf(await renderInvoicePdf(net))

    // A header wraps within its column: compared without the white space.
    expect(text.replace(/ /g, '')).toContain(
      'Price per kWh (excl. VAT)Flat fee (excl. VAT)Amount (excl. VAT)'.replace(/ /g, ''),
    )
    expect(text).not.toContain('incl. VAT')
  })

  it('shows the totals in the order of derivation: net sum, plus VAT per rate, total (gross)', async () => {
    const text = await textOf(await renderInvoicePdf(net))

    expect(text).toContain(
      'Net sum €12.31 ' +
        'of which at 7% (net) €3.31 plus VAT (7%) €0.23 ' +
        'of which at 19% (net) €9.00 plus VAT (19%) €1.71 ' +
        'Total (gross) €14.25',
    )
    expect(text).not.toContain('VAT included')
  })
})
