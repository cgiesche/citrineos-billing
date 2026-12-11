import { describe, expect, it } from 'vitest'
import { emailOf, generatedSignature, notYetSent, signatureOf } from './email.ts'

const period = { from: '2026-12-01', to: '2026-12-31' }
const signature = 'Ladepark Musterhof GmbH'

const invoice = {
  type: 'invoice' as const,
  number: 'RE-2027-0001',
  period,
  totalCents: 1234,
  currency: 'EUR',
  dueOn: '2027-03-15',
}
const cancellationInvoice = {
  type: 'cancellationInvoice' as const,
  title: { de: 'Stornorechnung', en: 'Cancellation Invoice' },
  number: 'RE-2027-0002',
  period,
  cancels: { number: 'RE-2027-0001', issuedOn: '2027-03-01' },
}
const chargingReceipt = { type: 'chargingReceipt' as const, number: 'LB-2027-0001', period }

describe('the email of a document', () => {
  it('names type and number of an Invoice in the subject, in German', () => {
    expect(emailOf(invoice, 'de', signature).subject).toBe('Rechnung RE-2027-0001')
  })

  it('holds number, period, total and due date of an Invoice, in German', () => {
    expect(emailOf(invoice, 'de', signature).text).toBe(
      [
        'Guten Tag,',
        '',
        'im Anhang erhalten Sie die Rechnung RE-2027-0001 für den Zeitraum 01.12.2026 bis 31.12.2026 als PDF.',
        '',
        'Rechnungsbetrag: 12,34 €',
        'Fällig am: 15.03.2027',
        '',
        'Mit freundlichen Grüßen',
        '',
        'Ladepark Musterhof GmbH',
        '',
      ].join('\n'),
    )
  })

  it('holds number, period, total and due date of an Invoice, in English', () => {
    const email = emailOf(invoice, 'en', signature)
    expect(email.subject).toBe('Invoice RE-2027-0001')
    expect(email.text).toBe(
      [
        'Hello,',
        '',
        'please find attached Invoice RE-2027-0001 for the period 1 Dec 2026 to 31 Dec 2026 as a PDF.',
        '',
        'Invoice total: €12.34',
        'Due on: 15 Mar 2027',
        '',
        'Kind regards',
        '',
        'Ladepark Musterhof GmbH',
        '',
      ].join('\n'),
    )
  })

  it('leaves the due date out where an Invoice froze none', () => {
    expect(emailOf({ ...invoice, dueOn: null }, 'de', signature).text).not.toContain('Fällig')
  })

  it('names the Invoice a Cancellation Invoice cancels, and no amount', () => {
    const german = emailOf(cancellationInvoice, 'de', signature)
    expect(german.subject).toBe('Stornorechnung RE-2027-0002')
    expect(german.text).toContain(
      'im Anhang erhalten Sie die Stornorechnung RE-2027-0002 für den Zeitraum 01.12.2026 bis 31.12.2026 als PDF.\n\nSie storniert die Rechnung RE-2027-0001 vom 01.03.2027.',
    )
    expect(german.text).not.toContain('€')
    const english = emailOf(cancellationInvoice, 'en', signature)
    expect(english.subject).toBe('Cancellation Invoice RE-2027-0002')
    expect(english.text).toContain(
      'please find attached Cancellation Invoice RE-2027-0002 for the period 1 Dec 2026 to 31 Dec 2026 as a PDF.\n\nIt cancels Invoice RE-2027-0001 of 1 Mar 2027.',
    )
  })

  it('holds number and period of a Charging Receipt', () => {
    const german = emailOf(chargingReceipt, 'de', signature)
    expect(german.subject).toBe('Ladebeleg LB-2027-0001')
    expect(german.text).toContain(
      'im Anhang erhalten Sie den Ladebeleg LB-2027-0001 für den Zeitraum 01.12.2026 bis 31.12.2026 als PDF.',
    )
    const english = emailOf(chargingReceipt, 'en', signature)
    expect(english.subject).toBe('Charging Receipt LB-2027-0001')
    expect(english.text).toContain(
      'please find attached Charging Receipt LB-2027-0001 for the period 1 Dec 2026 to 31 Dec 2026 as a PDF.',
    )
  })

  it.each([
    [invoice, 'de', 'Rechnung-RE-2027-0001.pdf'],
    [invoice, 'en', 'Invoice-RE-2027-0001.pdf'],
    [cancellationInvoice, 'de', 'Stornorechnung-RE-2027-0002.pdf'],
    [cancellationInvoice, 'en', 'Cancellation-Invoice-RE-2027-0002.pdf'],
    [chargingReceipt, 'de', 'Ladebeleg-LB-2027-0001.pdf'],
    [chargingReceipt, 'en', 'Charging-Receipt-LB-2027-0001.pdf'],
  ] as const)('names the attachment by type, number and language', (document, language, name) => {
    expect(emailOf(document, language, signature).fileName).toBe(name)
  })
})

describe('the signature', () => {
  const operator = {
    name: 'Ladepark Musterhof GmbH',
    nameLine2: '',
    street: 'Musterstraße 1',
    postalCode: '12345',
    city: 'Musterstadt',
    country: 'DE',
  }

  it('is generated from company name, address and Reply-To address', () => {
    expect(generatedSignature(operator, 'DE', 'de', 'billing@example.test')).toBe(
      'Ladepark Musterhof GmbH\nMusterstraße 1\n12345 Musterstadt\nbilling@example.test',
    )
  })

  it('names the country of an Operator abroad in the language of the document', () => {
    expect(generatedSignature({ ...operator, country: 'AT' }, 'DE', 'en', 'a@example.test')).toBe(
      'Ladepark Musterhof GmbH\nMusterstraße 1\n12345 Musterstadt\nAustria\na@example.test',
    )
  })

  it('is the one the Operator wrote for the language, and the generated one when that is empty', () => {
    const settings = { de: '  Ihr Ladepark-Team\nTel. 01234  ', en: ' \n' }
    expect(signatureOf(settings, 'de', () => 'generated')).toBe('Ihr Ladepark-Team\nTel. 01234')
    expect(signatureOf(settings, 'en', () => 'generated')).toBe('generated')
  })
})

describe('"not yet sent"', () => {
  const accepted = { channel: 'email' as const, outcome: 'accepted' as const }
  const failed = { channel: 'email' as const, outcome: 'failed' as const }
  const download = { channel: 'download' as const, outcome: null }

  it('holds for a document without a Delivery', () => {
    expect(notYetSent([])).toBe(true)
  })

  it('holds while every emailed Delivery failed', () => {
    expect(notYetSent([failed, failed])).toBe(true)
  })

  it('ends with an emailed Delivery the mail server accepted', () => {
    expect(notYetSent([failed, accepted])).toBe(false)
  })

  it('ends with a download Delivery', () => {
    expect(notYetSent([failed, download])).toBe(false)
  })
})
