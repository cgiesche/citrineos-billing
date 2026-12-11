import { extractText } from 'unpdf'
import { describe, expect, it } from 'vitest'
import { type InvoiceDocument, imageTypeOf, printsLogo, renderInvoicePdf } from './invoice-pdf.ts'

const document: InvoiceDocument = {
  number: 'RE-2027-0001',
  issuedOn: '2027-03-01',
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
  },
  lines: [
    {
      startedAt: new Date('2026-12-11T03:13:16Z'),
      endedAt: new Date('2026-12-11T04:43:16Z'),
      stationName: 'SIM-16',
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
}

/** The text of a rendered PDF, with every run of white space as one space. */
async function textOf(pdf: Buffer) {
  const { text } = await extractText(new Uint8Array(pdf), { mergePages: true })
  return text.replace(/\s+/g, ' ')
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
