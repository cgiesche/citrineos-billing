import { createRequire } from 'node:module'
import path from 'node:path'
import type { Content, TableCell } from 'pdfmake'
import pdfmake from 'pdfmake'
import type { Day, Period } from '../billing/rules.ts'
import type { FrozenBuyer, FrozenSeller, FrozenStation } from '../db/schema.ts'
import type { InvoiceTotals } from '../invoicing/pricing.ts'
import { germany } from '../jurisdiction/germany.ts'

/**
 * The Invoice layout: code shipped with the service and rendered in-process
 * by pdfmake (ADR 0008). Everything it prints comes in as `InvoiceDocument`;
 * it reads no database and knows no rule beyond how the values are written.
 */

/**
 * What an Invoice or a Cancellation Invoice prints. Number and date are absent
 * on the preview of a Draft.
 */
export type InvoiceDocument = {
  number: string | null
  /** The Invoice date. */
  issuedOn: Day | null
  /**
   * On a Cancellation Invoice: number and date of the Invoice it cancels. It
   * has the title and the sentence of the correction document, and no payment
   * block, whatever `payment` says.
   */
  cancels: { number: string; issuedOn: Day } | null
  /** The Billing Period, which serves as time of supply. */
  period: Period
  /** Decides every printed time. */
  timeZone: string
  /** The Operator's master data: sender block and footer text come from it. */
  seller: FrozenSeller
  /** The Operator's logo, where there is one. */
  logo: Logo | null
  buyer: FrozenBuyer
  lines: InvoiceDocumentLine[]
  /** The Stations of the lines, each once with its Location. */
  stations: FrozenStation[]
  totals: InvoiceTotals
  payment: InvoicePayment
}

/**
 * How and by when the Invoice is paid. The bank details are the seller's, the
 * payment reference is the number.
 */
export type InvoicePayment = {
  /** The payment term in whole days; absent while the Operator has set none. */
  termDays: number | null
  /** The due date; absent on the preview of a Draft, which has no Invoice date. */
  dueOn: Day | null
  /** What the EPC QR code holds; absent when none is printed. */
  epcQrPayload: string | null
}

/** Left, top, right, bottom. */
type Margin = [number, number, number, number]

/** A logo as the layout takes it: a PNG or JPEG file. */
export type Logo = { mediaType: string; data: Buffer }

export type InvoiceDocumentLine = {
  startedAt: Date
  endedAt: Date
  stationName: string
  label: string
  meterStartWh: number
  meterStopWh: number
  quantityWh: number
  unitPriceE4: number
  /** The flat fee of the Transaction; 0 for none. */
  flatFeeCents: number
  amountCents: number
}

// Real font files, shipped with pdfmake and embedded in every PDF, which keeps
// a later PDF/A output possible (spec section 5.8).
const fontFolder = path.join(
  path.dirname(createRequire(import.meta.url).resolve('pdfmake/package.json')),
  'fonts',
  'Roboto',
)
pdfmake.setFonts({
  Roboto: {
    normal: path.join(fontFolder, 'Roboto-Regular.ttf'),
    bold: path.join(fontFolder, 'Roboto-Medium.ttf'),
    italics: path.join(fontFolder, 'Roboto-Italic.ttf'),
    bolditalics: path.join(fontFolder, 'Roboto-MediumItalic.ttf'),
  },
})
// A layout loads the fonts above and nothing else: no address, no other file.
pdfmake.setUrlAccessPolicy(() => false)
pdfmake.setLocalAccessPolicy((file) => path.resolve(file).startsWith(fontFolder + path.sep))

const { locale, currency, invoice: texts, cancellationInvoice } = germany

const money = new Intl.NumberFormat(locale, { style: 'currency', currency })
/** A unit price shows its cents and, where it has them, up to 4 decimals. */
const unitPrice = new Intl.NumberFormat(locale, {
  style: 'currency',
  currency,
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
})
const kwh = new Intl.NumberFormat(locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 })
const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 2 })
// A day is written without regard to any time zone: it is a calendar date.
const dayFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' })
const day = (value: Day) => dayFormat.format(new Date(`${value}T00:00:00Z`))

/** The type of an image file the layout can print, told by its first bytes. */
export function imageTypeOf(file: Buffer): 'image/png' | 'image/jpeg' | undefined {
  if (file.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return 'image/png'
  if (file.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg'
  return undefined
}

/** The logo as pdfmake takes it, fitted into the corner above the sender block. */
const logoImage = (logo: Logo) => ({
  image: `data:${logo.mediaType};base64,${logo.data.toString('base64')}`,
  fit: [200, 60] as [number, number],
})

/** Whether the layout can print a logo: a file it cannot read would fail every rendering. */
export async function printsLogo(logo: Logo): Promise<boolean> {
  try {
    await pdfmake
      .createPdf({ defaultStyle: { font: 'Roboto' }, content: [logoImage(logo)] })
      .getBuffer()
    return true
  } catch {
    return false
  }
}

/** An IBAN as printed: in groups of four. */
const printedIban = (iban: string) => iban.replace(/(.{4})(?=.)/g, '$1 ')

const FOOTER_FONT_SIZE = 7
/** The height of a footer line, and how many characters fit on one. */
const FOOTER_LINE_HEIGHT = 9.5
const FOOTER_LINE_CHARACTERS = 130

/** How many lines the footer text takes: its own, and those a long one wraps into. */
const footerLines = (text: string) =>
  text === ''
    ? 0
    : text
        .split('\n')
        .reduce(
          (sum, line) => sum + Math.max(1, Math.ceil(line.length / FOOTER_LINE_CHARACTERS)),
          0,
        )

/** The table of the lines: a rule under the header and a thin one under each line. */
const lineTable = {
  hLineWidth: (row: number) => (row === 0 ? 0 : row === 1 ? 1 : 0.5),
  vLineWidth: () => 0,
  hLineColor: (row: number) => (row === 1 ? '#000000' : '#bbbbbb'),
  paddingLeft: (column: number) => (column === 0 ? 0 : 3),
  paddingRight: (column: number, node: { table: { body: unknown[][] } }) =>
    column === (node.table.body[0]?.length ?? 0) - 1 ? 0 : 3,
}

/**
 * Renders the Invoice or the Cancellation Invoice; without a number it is the
 * preview of a Draft, with a watermark.
 */
export function renderInvoicePdf(document: InvoiceDocument): Promise<Buffer> {
  const time = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: document.timeZone,
  })
  const isDraft = document.number === null
  const title = document.cancels ? cancellationInvoice.title : texts.title

  const header: [string, string][] = [
    ...(document.number === null ? [] : [[texts.number, document.number] as [string, string]]),
    ...(document.issuedOn === null
      ? []
      : [[texts.date, day(document.issuedOn)] as [string, string]]),
    [texts.customerNumber, String(document.buyer.customerNumber)],
    ...(document.buyer.customerReference
      ? [[texts.customerReference, document.buyer.customerReference] as [string, string]]
      : []),
    [texts.period, `${day(document.period.from)} – ${day(document.period.to)}`],
  ]

  const right = (text: string): TableCell => ({ text, alignment: 'right' })
  const head = (text: string, alignment: 'left' | 'right' = 'left'): TableCell => ({
    text,
    alignment,
    bold: true,
  })
  const columns = texts.columns
  // The flat fee has a column where a line has one, and none otherwise. On a
  // Cancellation Invoice it is negative.
  const withFlatFee = document.lines.some((line) => line.flatFeeCents !== 0)
  const flatFeeCell = (cell: TableCell): TableCell[] => (withFlatFee ? [cell] : [])
  const lineRows: TableCell[][] = document.lines.map((line) => [
    time.format(line.startedAt),
    time.format(line.endedAt),
    line.stationName,
    line.label,
    right(kwh.format(line.meterStartWh / 1000)),
    right(kwh.format(line.meterStopWh / 1000)),
    right(kwh.format(line.quantityWh / 1000)),
    right(unitPrice.format(line.unitPriceE4 / 10_000)),
    ...flatFeeCell(right(line.flatFeeCents !== 0 ? money.format(line.flatFeeCents / 100) : '')),
    right(money.format(line.amountCents / 100)),
  ])

  const totalRows: TableCell[][] = [
    [head(texts.totals.gross), head(money.format(document.totals.grossCents / 100), 'right')],
    ...document.totals.vatBreakdown.flatMap((block) => [
      [
        texts.totals.includedVat(percent.format(block.rateBasisPoints / 10_000)),
        right(money.format(block.vatCents / 100)),
      ],
    ]),
    [texts.totals.net, right(money.format(document.totals.netCents / 100))],
  ]

  const sellerIdentifiers = document.seller.taxIdentifiers.map(
    ({ scheme, value }) => `${texts.taxIdentifier[scheme] ?? scheme}: ${value}`,
  )

  const { seller } = document
  const contact = [
    ...(seller.phone === '' ? [] : [`${texts.contact.phone}: ${seller.phone}`]),
    ...(seller.email === '' ? [] : [`${texts.contact.email}: ${seller.email}`]),
    ...(seller.website === '' ? [] : [seller.website]),
  ]
  const { payment } = document
  const { bank } = seller
  const paymentTerm =
    payment.termDays === null
      ? []
      : payment.termDays === 0
        ? [texts.payment.payableImmediately]
        : payment.dueOn === null
          ? [texts.payment.payableWithin(payment.termDays)]
          : [texts.payment.payableBy(day(payment.dueOn))]
  const paymentRows: [string, string][] = [
    ...(bank
      ? [
          [texts.payment.accountHolder, bank.accountHolder] as [string, string],
          [texts.payment.iban, printedIban(bank.iban)] as [string, string],
          ...(bank.bic === '' ? [] : [[texts.payment.bic, bank.bic] as [string, string]]),
          ...(bank.bankName === ''
            ? []
            : [[texts.payment.bankName, bank.bankName] as [string, string]]),
        ]
      : []),
    ...(document.number === null
      ? []
      : [[texts.payment.reference, document.number] as [string, string]]),
  ]
  const paymentBlock: Content = {
    // The block stays on one page.
    unbreakable: true,
    margin: [0, 16, 0, 0],
    columns: [
      {
        width: '*',
        stack: [
          { text: texts.payment.title, style: 'heading' },
          ...paymentTerm.map((text) => ({ text })),
          ...(paymentRows.length > 0
            ? [
                {
                  layout: 'noBorders',
                  margin: [0, 4, 0, 0] as Margin,
                  table: { widths: [110, '*'], body: paymentRows },
                },
              ]
            : []),
        ],
      },
      ...(payment.epcQrPayload === null
        ? []
        : [
            {
              width: 'auto',
              stack: [
                // The EPC asks for error correction level M.
                { qr: payment.epcQrPayload, eccLevel: 'M' as const, fit: 90 },
                {
                  text: texts.payment.qrCaption,
                  fontSize: FOOTER_FONT_SIZE,
                  alignment: 'center' as const,
                  margin: [0, 3, 0, 0] as Margin,
                },
              ],
            },
          ]),
    ],
  }

  /**
   * Each Station once: its name with its meter serial number where it has
   * one, its Location where it has one, and the disclosure text for its
   * Metering Statement.
   */
  const stationBlock: Content =
    document.stations.length === 0
      ? []
      : {
          margin: [0, 16, 0, 0],
          stack: [
            { text: texts.stations.title, style: 'heading' },
            ...document.stations.map((station, index) => {
              const name = station.meterSerialNumber
                ? `${station.name}, ${germany.meterSerialNumber(station.meterSerialNumber)}`
                : station.name
              return {
                margin: [0, index === 0 ? 0 : 6, 0, 0] as Margin,
                stack: [
                  {
                    text: station.location
                      ? `${name}: ${germany.addressLines(station.location).join(', ')}`
                      : name,
                  },
                  // A Cancellation Invoice repeats the Station texts of an Invoice issued
                  // before the disclosure text was printed: it had none.
                  ...(station.meteringStatement ? [{ text: germany.disclosureText(station) }] : []),
                ],
              }
            }),
          ],
        }

  const footerHeight = footerLines(seller.footerText) * FOOTER_LINE_HEIGHT

  const content: Content = [
    {
      columns: [
        {
          width: '*',
          text: germany.addressLines(document.buyer).join('\n'),
          margin: [0, 60, 0, 0],
        },
        {
          width: 200,
          stack: [
            ...(document.logo
              ? [{ ...logoImage(document.logo), margin: [0, 0, 0, 8] as Margin }]
              : []),
            { text: germany.addressLines(seller).join('\n') },
            ...(contact.length > 0
              ? [{ text: contact.join('\n'), margin: [0, 4, 0, 0] as Margin }]
              : []),
            { text: sellerIdentifiers.join('\n'), margin: [0, 4, 0, 0] as Margin },
          ],
        },
      ],
    },
    { text: title, style: 'title', margin: [0, 40, 0, 10] },
    {
      layout: 'noBorders',
      table: { widths: [110, '*'], body: header.map(([label, value]) => [label, value]) },
    },
    ...(document.cancels
      ? [
          {
            text: cancellationInvoice.cancels(
              document.cancels.number,
              day(document.cancels.issuedOn),
            ),
            margin: [0, 12, 0, 0] as Margin,
          },
        ]
      : []),
    { text: texts.supply, margin: [0, 12, 0, 8] },
    {
      layout: lineTable,
      // The tenth column fits a portrait page only in a smaller type.
      ...(withFlatFee ? { fontSize: 7 } : {}),
      table: {
        // The header row is repeated on every page the table runs onto, and no line is cut in two.
        headerRows: 1,
        dontBreakRows: true,
        // Nine or ten columns on a portrait page: the two texts share what the numbers leave.
        widths: withFlatFee
          ? [40, 40, '*', '*', 40, 40, 28, 40, 36, 36]
          : [58, 58, '*', '*', 46, 46, 30, 46, 40],
        body: [
          [
            head(columns.start),
            head(columns.end),
            head(columns.station),
            head(columns.label),
            head(columns.meterStart, 'right'),
            head(columns.meterStop, 'right'),
            head(columns.quantity, 'right'),
            head(columns.unitPrice, 'right'),
            ...flatFeeCell(head(columns.flatFee, 'right')),
            head(columns.amount, 'right'),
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
    // A Cancellation Invoice asks for no payment.
    ...(document.cancels ? [] : [paymentBlock]),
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
      info: { title: [title, document.number].filter(Boolean).join(' ') },
      ...(isDraft ? { watermark: { text: texts.draftWatermark, opacity: 0.12, bold: true } } : {}),
      footer: (page, pages) => ({
        margin: [45, 14, 45, 0],
        fontSize: FOOTER_FONT_SIZE,
        alignment: 'center',
        stack: [
          ...(seller.footerText === '' ? [] : [{ text: seller.footerText, color: '#444444' }]),
          { text: texts.page(page, pages), margin: [0, 4, 0, 0] as Margin },
        ],
      }),
      content,
    })
    .getBuffer()
}
