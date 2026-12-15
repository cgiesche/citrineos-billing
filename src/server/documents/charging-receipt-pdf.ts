import type { Content, TableCell } from 'pdfmake'
import pdfmake from 'pdfmake'
import type { Language } from '../../shared/i18n/index.ts'
import { receiptAddressing } from '../../shared/receipt-addressing.ts'
import type { Day, Period } from '../billing/rules.ts'
import type {
  FrozenCostBasis,
  FrozenCustomer,
  FrozenIssuer,
  FrozenReceiptStation,
} from '../db/schema.ts'
import type { Jurisdiction } from '../jurisdiction/jurisdiction.ts'
import type { MonthlySubtotal } from '../receipts/receipt-lines.ts'
import { chargingReceiptTexts } from './charging-receipt-texts.ts'
// The Invoice layout sets up the fonts and what a layout may load.
import {
  FOOTER_FONT_SIZE,
  FOOTER_LINE_HEIGHT,
  footerLines,
  type Logo,
  lineTable,
  logoImage,
  type Margin,
} from './invoice-pdf.ts'
import { addressLines, invoiceTexts } from './invoice-texts.ts'

/**
 * The Charging Receipt layout (spec section 5.6): code shipped with the
 * service and rendered in-process by pdfmake (ADR 0008). Everything it
 * prints comes in as `ChargingReceiptDocument`. It prints no VAT rate or
 * amount, no tax identifier, no bank details, no payment block, no Customer
 * Reference and no Location, and has nowhere to take them from.
 */

/** What a Charging Receipt prints. Number and date are absent on the preview of a Draft. */
export type ChargingReceiptDocument = {
  /** The one language of the document: its texts, and how its dates, numbers and money are written. */
  language: Language
  number: string | null
  /** The document date. */
  issuedOn: Day | null
  /** The Receipt Period. */
  period: Period
  /** Decides every printed time. */
  timeZone: string
  /** On a replacement: the withdrawn Charging Receipt it replaces. */
  replaces: { number: string; issuedOn: Day } | null
  /** The Operator's master data. The footer text comes from it, and the sender block unless the employer is addressed. */
  issuer: FrozenIssuer
  /** The Operator's logo, where there is one; printed only where the Operator is the sender. */
  logo: Logo | null
  customer: FrozenCustomer
  // Of the Assignment. The employer is empty where it names none, and is the one addressed where it does (ADR 0012).
  vehicleReference: string
  employerName: string
  employerAddress: string
  lines: ChargingReceiptDocumentLine[]
  /** The subtotals per calendar month; none when the Receipt Period lies within one. */
  subtotals: MonthlySubtotal[]
  /** Absent with quantity only, which has no money total. */
  totalCents: number | null
  /** The Stations of the lines, each once. */
  stations: FrozenReceiptStation[]
  costBasis: FrozenCostBasis
  legal: ChargingReceiptLegal
}

/** With quantity only a line has neither price nor amount. */
export type ChargingReceiptDocumentLine = {
  startedAt: Date
  /** Absent where CitrineOS held no end time. */
  endedAt: Date | null
  stationName: string
  label: string
  meterStartWh: number
  meterStopWh: number
  quantityWh: number
  unitPriceE4: number | null
  amountCents: number | null
}

/**
 * What the Jurisdiction decides of the printing of a Charging Receipt. The
 * layout itself holds no rule and no legal text of any country.
 */
export type ChargingReceiptLegal = {
  /** ISO 4217. */
  currency: string
  /** ISO 3166: an address there is printed without its country. */
  homeCountry: string
  /** The not-an-invoice statement with the legal reference. */
  notAnInvoice: string
  /** Names the withdrawn Charging Receipt a replacement replaces, the date as printed. */
  replacementNote: (replaced: { number: string; date: string }) => string
  /** The Cost Basis block of a statutory method, by its code; the value comes written out as a number. */
  statutoryCostBasisText: (method: string, year: number, value: string) => string | undefined
  /** The disclosure text of a Station, by its Metering Statement. */
  disclosureText: (station: FrozenReceiptStation) => string
}

/** What a Jurisdiction decides of a Charging Receipt in one language. */
export function chargingReceiptLegal(
  jurisdiction: Jurisdiction,
  language: Language,
): ChargingReceiptLegal {
  return {
    currency: jurisdiction.currency,
    homeCountry: jurisdiction.country,
    notAnInvoice: jurisdiction.chargingReceipt.notAnInvoice[language],
    replacementNote: jurisdiction.chargingReceipt.replacementNote[language],
    statutoryCostBasisText: (method, year, value) =>
      jurisdiction.statutoryCostBases
        .find((each) => each.code === method)
        ?.text[language](year, value),
    disclosureText: jurisdiction.disclosureText[language],
  }
}

/** Renders the Charging Receipt; without a number it is the preview of a Draft, with a watermark. */
export function renderChargingReceiptPdf(document: ChargingReceiptDocument): Promise<Buffer> {
  const texts = chargingReceiptTexts[document.language]
  // What a Charging Receipt words as an Invoice does.
  const shared = invoiceTexts[document.language]
  const { locale, columns } = shared
  const { legal, issuer, costBasis } = document
  const { currency } = legal
  const kwh = new Intl.NumberFormat(locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 })
  // A day is written without regard to any time zone: it is a calendar date.
  const dayFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' })
  const day = (value: Day) => dayFormat.format(new Date(`${value}T00:00:00Z`))
  const monthFormat = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  const time = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: document.timeZone,
  })
  /** The month a line counts into: that of its start day, as `YYYY-MM`. */
  const monthOf = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    timeZone: document.timeZone,
  })
  const money = new Intl.NumberFormat(locale, { style: 'currency', currency })
  /** A unit price shows its cents and, where it has them, up to 4 decimals. */
  const priceDigits = { minimumFractionDigits: 2, maximumFractionDigits: 4 }
  const unitPrice = new Intl.NumberFormat(locale, { style: 'currency', currency, ...priceDigits })
  const plainPrice = new Intl.NumberFormat(locale, priceDigits)
  const address = (party: Parameters<typeof addressLines>[0]) =>
    addressLines(party, legal.homeCountry, document.language)
  const addressing = receiptAddressing(document)
  const recipientLines =
    addressing.to === 'employer'
      ? [addressing.recipient.name, addressing.recipient.address].filter(Boolean)
      : address(addressing.recipient)
  const isDraft = document.number === null
  // With quantity only there is no price column, no amount and no money total.
  const withPrices = costBasis.method !== 'quantityOnly'

  const header: [string, string][] = [
    ...(document.number === null ? [] : [[texts.number, document.number] as [string, string]]),
    ...(document.issuedOn === null
      ? []
      : [[texts.date, day(document.issuedOn)] as [string, string]]),
    // Where the Operator is not the sender, this names it as the issuer, with the Customer Number it gave.
    addressing.to === 'employer'
      ? [
          texts.issuer,
          `${address(issuer).join(', ')} (${shared.customerNumber} ${document.customer.customerNumber})`,
        ]
      : [shared.customerNumber, String(document.customer.customerNumber)],
    [texts.period, `${day(document.period.from)} – ${day(document.period.to)}`],
    ...(document.vehicleReference === ''
      ? []
      : [[texts.vehicle, document.vehicleReference] as [string, string]]),
  ]

  const right = (text: string): TableCell => ({ text, alignment: 'right' })
  const head = (text: string, alignment: 'left' | 'right' = 'left'): TableCell => ({
    text,
    alignment,
    bold: true,
  })
  const priceCells = (price: TableCell, amount: TableCell): TableCell[] =>
    withPrices ? [price, amount] : []
  const amountText = (cents: number | null) => (cents === null ? '' : money.format(cents / 100))
  /** The subtotal of a calendar month, under the last line of the month. */
  const subtotalRow = (subtotal: MonthlySubtotal): TableCell[] => [
    {
      text: texts.subtotal(monthFormat.format(new Date(`${subtotal.month}-01T00:00:00Z`))),
      colSpan: 6,
      bold: true,
    },
    ...Array.from({ length: 5 }, () => ''),
    { text: kwh.format(subtotal.quantityWh / 1000), alignment: 'right', bold: true },
    ...priceCells('', { text: amountText(subtotal.amountCents), alignment: 'right', bold: true }),
  ]
  const lineRows: TableCell[][] = document.lines.flatMap((line, index) => {
    const month = monthOf.format(line.startedAt)
    const next = document.lines[index + 1]
    const subtotal =
      next && monthOf.format(next.startedAt) === month
        ? undefined
        : document.subtotals.find((each) => each.month === month)
    return [
      [
        time.format(line.startedAt),
        line.endedAt ? time.format(line.endedAt) : '–',
        line.stationName,
        line.label,
        right(kwh.format(line.meterStartWh / 1000)),
        right(kwh.format(line.meterStopWh / 1000)),
        right(kwh.format(line.quantityWh / 1000)),
        ...priceCells(
          right(line.unitPriceE4 === null ? '' : unitPrice.format(line.unitPriceE4 / 10_000)),
          right(amountText(line.amountCents)),
        ),
      ],
      ...(subtotal ? [subtotalRow(subtotal)] : []),
    ]
  })

  const totalQuantityWh = document.lines.reduce((sum, line) => sum + line.quantityWh, 0)
  const totalRows: TableCell[][] = [
    [head(texts.totalQuantity), head(`${kwh.format(totalQuantityWh / 1000)} kWh`, 'right')],
    ...(withPrices && document.totalCents !== null
      ? [[head(texts.total), head(money.format(document.totalCents / 100), 'right')]]
      : []),
  ]

  /** The Cost Basis block: the words of the core for its two methods, of the Jurisdiction for a statutory one. */
  const costBasisTexts: string[] =
    costBasis.method === 'quantityOnly'
      ? [texts.costBasis.quantityOnly]
      : costBasis.method === 'householdSupplierPrice'
        ? [
            texts.costBasis.householdSupplierPrice,
            ...costBasis.householdPrices.map(({ validFrom, priceE4 }) =>
              texts.costBasis.householdPrice(day(validFrom), unitPrice.format(priceE4 / 10_000)),
            ),
          ]
        : costBasis.statutory
          ? [
              legal.statutoryCostBasisText(
                costBasis.method,
                costBasis.statutory.year,
                plainPrice.format(costBasis.statutory.valueE4 / 10_000),
              ) ?? '',
            ].filter(Boolean)
          : []

  const contact = [
    ...(issuer.phone === '' ? [] : [`${shared.contact.phone}: ${issuer.phone}`]),
    ...(issuer.email === '' ? [] : [`${shared.contact.email}: ${issuer.email}`]),
    ...(issuer.website === '' ? [] : [issuer.website]),
  ]

  /** Each Station once: its name with its meter serial number where it has one, and its disclosure text. */
  const stationBlock: Content =
    document.stations.length === 0
      ? []
      : {
          margin: [0, 16, 0, 0],
          stack: [
            { text: shared.stations.title, style: 'heading' },
            ...document.stations.map((station, index) => ({
              margin: [0, index === 0 ? 0 : 6, 0, 0] as Margin,
              stack: [
                {
                  text: station.meterSerialNumber
                    ? `${station.name}, ${shared.stations.meterSerialNumber(station.meterSerialNumber)}`
                    : station.name,
                },
                { text: legal.disclosureText(station) },
              ],
            })),
          ],
        }

  const footerHeight = footerLines(issuer.footerText) * FOOTER_LINE_HEIGHT

  const content: Content = [
    {
      columns: [
        { width: '*', text: recipientLines.join('\n'), margin: [0, 60, 0, 0] },
        {
          width: 200,
          stack: [
            ...(document.logo && addressing.to === 'customer'
              ? [{ ...logoImage(document.logo), margin: [0, 0, 0, 8] as Margin }]
              : []),
            { text: address(addressing.sender).join('\n') },
            ...(contact.length > 0 && addressing.to === 'customer'
              ? [{ text: contact.join('\n'), margin: [0, 4, 0, 0] as Margin }]
              : []),
          ],
        },
      ],
    },
    { text: texts.title, style: 'title', margin: [0, 40, 0, 10] },
    {
      layout: 'noBorders',
      table: { widths: [110, '*'], body: header.map(([label, value]) => [label, value]) },
    },
    ...(document.replaces
      ? [
          {
            text: legal.replacementNote({
              number: document.replaces.number,
              date: day(document.replaces.issuedOn),
            }),
            margin: [0, 12, 0, 0] as Margin,
          },
        ]
      : []),
    { text: legal.notAnInvoice, margin: [0, 12, 0, 8] },
    {
      layout: lineTable,
      table: {
        // The header row is repeated on every page the table runs onto, and no line is cut in two.
        headerRows: 1,
        dontBreakRows: true,
        widths: withPrices
          ? [58, 58, '*', '*', 46, 46, 30, 46, 40]
          : [58, 58, '*', '*', 52, 52, 40],
        body: [
          [
            head(columns.start),
            head(columns.end),
            head(columns.station),
            head(columns.label),
            head(columns.meterStart, 'right'),
            head(columns.meterStop, 'right'),
            head(columns.quantity, 'right'),
            ...priceCells(head(columns.unitPrice, 'right'), head(columns.amount, 'right')),
          ],
          ...lineRows,
        ],
      },
    },
    {
      margin: [0, 12, 0, 0],
      columns: [
        { width: '*', text: '' },
        { width: 'auto', layout: 'noBorders', table: { widths: [200, 70], body: totalRows } },
      ],
    },
    ...(costBasisTexts.length > 0
      ? [{ margin: [0, 12, 0, 0] as Margin, stack: costBasisTexts.map((text) => ({ text })) }]
      : []),
    stationBlock,
  ]

  return pdfmake
    .createPdf({
      pageSize: 'A4',
      // The bottom margin holds the footer text of the Operator and the page number.
      pageMargins: [45, 50, 45, 50 + footerHeight],
      defaultStyle: { font: 'Roboto', fontSize: 8, lineHeight: 1.15 },
      styles: {
        title: { fontSize: 16, bold: true },
        heading: { bold: true, margin: [0, 0, 0, 3] },
      },
      info: { title: [texts.title, document.number].filter(Boolean).join(' ') },
      ...(isDraft ? { watermark: { text: shared.draftWatermark, opacity: 0.12, bold: true } } : {}),
      footer: (page, pages) => ({
        margin: [45, 14, 45, 0],
        fontSize: FOOTER_FONT_SIZE,
        alignment: 'center',
        stack: [
          ...(issuer.footerText === '' ? [] : [{ text: issuer.footerText, color: '#444444' }]),
          { text: shared.page(page, pages), margin: [0, 4, 0, 0] as Margin },
        ],
      }),
      content,
    })
    .getBuffer()
}
