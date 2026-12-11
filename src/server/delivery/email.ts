import type { Language } from '../../shared/i18n/index.ts'
import type { Day, Period } from '../billing/rules.ts'
import { chargingReceiptTexts } from '../documents/charging-receipt-texts.ts'
import { addressLines, correctionFileName, invoiceTexts } from '../documents/invoice-texts.ts'

/**
 * What the email of an issued document says of it (spec section 8), all of it
 * frozen on the document. The Customer Number is deliberately not among it.
 */
export type EmailedDocument =
  | {
      type: 'invoice'
      number: string
      period: Period
      totalCents: number
      /** ISO 4217. */
      currency: string
      /** Absent on an Invoice issued before the payment term existed. */
      dueOn: Day | null
    }
  | {
      type: 'cancellationInvoice'
      /** The name the Jurisdiction gives the correction document. */
      title: Record<Language, string>
      number: string
      period: Period
      /** The Invoice it cancels. */
      cancels: { number: string; issuedOn: Day }
    }
  | { type: 'chargingReceipt'; number: string; period: Period }

type Texts = {
  greeting: string
  invoice: (number: string, from: string, to: string) => string
  total: (amount: string) => string
  dueOn: (date: string) => string
  cancellationInvoice: (title: string, number: string, from: string, to: string) => string
  cancels: (number: string, date: string) => string
  chargingReceipt: (number: string, from: string, to: string) => string
  closing: string
  test: { subject: string; body: string }
}

/**
 * The fixed texts of the emails: one per document type and language. There is
 * no template editor and no free text per send.
 */
const texts: Record<Language, Texts> = {
  de: {
    greeting: 'Guten Tag,',
    invoice: (number, from, to) =>
      `im Anhang erhalten Sie die Rechnung ${number} für den Zeitraum ${from} bis ${to} als PDF.`,
    total: (amount) => `Rechnungsbetrag: ${amount}`,
    dueOn: (date) => `Fällig am: ${date}`,
    cancellationInvoice: (title, number, from, to) =>
      `im Anhang erhalten Sie die ${title} ${number} für den Zeitraum ${from} bis ${to} als PDF.`,
    cancels: (number, date) => `Sie storniert die Rechnung ${number} vom ${date}.`,
    chargingReceipt: (number, from, to) =>
      `im Anhang erhalten Sie den Ladebeleg ${number} für den Zeitraum ${from} bis ${to} als PDF.`,
    closing: 'Mit freundlichen Grüßen',
    test: {
      subject: 'Test-E-Mail der Abrechnung',
      body: 'dies ist eine Test-E-Mail. Der Mailserver hat sie angenommen: Der E-Mail-Versand von Dokumenten ist eingerichtet.',
    },
  },
  en: {
    greeting: 'Hello,',
    invoice: (number, from, to) =>
      `please find attached Invoice ${number} for the period ${from} to ${to} as a PDF.`,
    total: (amount) => `Invoice total: ${amount}`,
    dueOn: (date) => `Due on: ${date}`,
    cancellationInvoice: (title, number, from, to) =>
      `please find attached ${title} ${number} for the period ${from} to ${to} as a PDF.`,
    cancels: (number, date) => `It cancels Invoice ${number} of ${date}.`,
    chargingReceipt: (number, from, to) =>
      `please find attached Charging Receipt ${number} for the period ${from} to ${to} as a PDF.`,
    closing: 'Kind regards',
    test: {
      subject: 'Test email from billing',
      body: 'this is a test email. The mail server accepted it: sending documents by email is set up.',
    },
  },
}

export type Email = {
  subject: string
  /** Plain text; there is no HTML part. */
  text: string
  /** The name of the attached PDF, which is the name of the download too. */
  fileName: string
}

/** The name of the PDF file of an issued document, in the language of the document. */
export function fileNameOf(document: EmailedDocument, language: Language): string {
  switch (document.type) {
    case 'invoice':
      return invoiceTexts[language].fileName(document.number)
    case 'cancellationInvoice':
      return correctionFileName(document.title[language], document.number)
    case 'chargingReceipt':
      return chargingReceiptTexts[language].fileName(document.number)
  }
}

/**
 * The one email of a document: subject, plain text and the name of the
 * attachment, in the language frozen on the document.
 */
export function emailOf(document: EmailedDocument, language: Language, signature: string): Email {
  const t = texts[language]
  const { locale } = invoiceTexts[language]
  // A day is written without regard to any time zone: it is a calendar date.
  const dayFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' })
  const day = (value: Day) => dayFormat.format(new Date(`${value}T00:00:00Z`))
  const [from, to] = [day(document.period.from), day(document.period.to)]

  let title: string
  let paragraphs: string[]
  switch (document.type) {
    case 'invoice': {
      title = invoiceTexts[language].title
      const money = new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: document.currency,
      })
      paragraphs = [
        t.invoice(document.number, from, to),
        [
          t.total(money.format(document.totalCents / 100)),
          ...(document.dueOn ? [t.dueOn(day(document.dueOn))] : []),
        ].join('\n'),
      ]
      break
    }
    case 'cancellationInvoice':
      title = document.title[language]
      paragraphs = [
        t.cancellationInvoice(title, document.number, from, to),
        t.cancels(document.cancels.number, day(document.cancels.issuedOn)),
      ]
      break
    case 'chargingReceipt':
      title = chargingReceiptTexts[language].title
      paragraphs = [t.chargingReceipt(document.number, from, to)]
      break
  }

  return {
    subject: `${title} ${document.number}`,
    text: `${[t.greeting, ...paragraphs, t.closing, signature].join('\n\n')}\n`,
    fileName: fileNameOf(document, language),
  }
}

/** The test email of the settings page: as a document's email goes out, without a document. */
export function testEmailOf(language: Language, signature: string): Omit<Email, 'fileName'> {
  const t = texts[language]
  return {
    subject: t.test.subject,
    text: `${[t.greeting, t.test.body, t.closing, signature].join('\n\n')}\n`,
  }
}

type Sender = {
  name: string
  nameLine2: string
  street: string
  postalCode: string
  city: string
  country: string
}

/**
 * The signature where the Operator wrote none: company name, address and the
 * Reply-To address.
 */
export function generatedSignature(
  operator: Sender,
  homeCountry: string,
  language: Language,
  replyTo: string,
): string {
  return [...addressLines(operator, homeCountry, language), replyTo].join('\n')
}

/**
 * The signature of an email in a language: the one the Operator wrote, or the
 * generated one when that is empty. A missing signature never blocks sending.
 */
export function signatureOf(
  written: Record<Language, string>,
  language: Language,
  generated: () => string,
): string {
  return written[language].trim() || generated()
}

/**
 * A document counts as not yet sent while it has neither an emailed Delivery
 * the mail server accepted nor a download Delivery.
 */
export function notYetSent(
  deliveries: { channel: 'email' | 'download'; outcome: 'accepted' | 'failed' | null }[],
): boolean {
  return !deliveries.some(
    (delivery) => delivery.channel === 'download' || delivery.outcome === 'accepted',
  )
}
