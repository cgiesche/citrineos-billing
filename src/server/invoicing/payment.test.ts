import { describe, expect, it } from 'vitest'
import { dueDate, epcQrPayload, paymentStatus } from './payment.ts'

describe('the due date', () => {
  it('is the Invoice date plus the payment term in days', () => {
    expect(dueDate('2026-12-10', 14)).toBe('2026-12-24')
  })

  it('is the Invoice date for a term of 0 days', () => {
    expect(dueDate('2026-12-10', 0)).toBe('2026-12-10')
  })

  it('runs over the end of a month and of a year', () => {
    expect(dueDate('2026-12-20', 14)).toBe('2027-01-03')
    expect(dueDate('2027-02-20', 14)).toBe('2027-03-06')
  })

  it('counts the 29 February of a leap year', () => {
    expect(dueDate('2028-02-20', 14)).toBe('2028-03-05')
  })

  it('counts calendar days over a change of the clocks', () => {
    expect(dueDate('2027-03-20', 30)).toBe('2027-04-19')
    expect(dueDate('2027-10-20', 30)).toBe('2027-11-19')
  })
})

describe('the payload of the EPC QR code', () => {
  const bank = {
    accountHolder: 'Ladepark Musterhof GmbH',
    iban: 'DE89370400440532013000',
    bic: 'COBADEFFXXX',
    bankName: 'Musterbank',
  }
  const payment = { bank, currency: 'EUR', totalCents: 1231, reference: 'RE-2027-0001' }

  it('follows the EPC format: a SEPA credit transfer of the total with the Invoice number as remittance text', () => {
    // EPC069-12, version 002: service tag, version, character set (1 = UTF-8),
    // identification, BIC, name, IBAN, amount, purpose, structured reference,
    // unstructured remittance text.
    expect(epcQrPayload(payment)).toBe(
      [
        'BCD',
        '002',
        '1',
        'SCT',
        'COBADEFFXXX',
        'Ladepark Musterhof GmbH',
        'DE89370400440532013000',
        'EUR12.31',
        '',
        '',
        'RE-2027-0001',
      ].join('\n'),
    )
  })

  it('leaves the line of the BIC empty where none is stored', () => {
    expect(epcQrPayload({ ...payment, bank: { ...bank, bic: '' } })?.split('\n')).toEqual([
      'BCD',
      '002',
      '1',
      'SCT',
      '',
      'Ladepark Musterhof GmbH',
      'DE89370400440532013000',
      'EUR12.31',
      '',
      '',
      'RE-2027-0001',
    ])
  })

  it('writes the amount with a point and two decimals', () => {
    const amount = (totalCents: number) => epcQrPayload({ ...payment, totalCents })?.split('\n')[7]

    expect(amount(1)).toBe('EUR0.01')
    expect(amount(50)).toBe('EUR0.50')
    expect(amount(100_000)).toBe('EUR1000.00')
    expect(amount(123_456_789)).toBe('EUR1234567.89')
  })

  it('cuts the name of the account holder to the 70 characters the format allows', () => {
    const long = 'Gemeinschaft der Wohnungseigentümer '.repeat(3)

    expect(
      epcQrPayload({ ...payment, bank: { ...bank, accountHolder: long } })?.split('\n')[5],
    ).toBe(long.slice(0, 70))
  })

  it('is absent without an IBAN', () => {
    expect(epcQrPayload({ ...payment, bank: null })).toBeNull()
  })

  it('is absent in a currency other than EUR', () => {
    expect(epcQrPayload({ ...payment, currency: 'CHF' })).toBeNull()
  })

  it('is absent unless the total is positive', () => {
    expect(epcQrPayload({ ...payment, totalCents: 0 })).toBeNull()
    expect(epcQrPayload({ ...payment, totalCents: -1231 })).toBeNull()
  })

  it('is absent for a total beyond what the format can hold', () => {
    expect(epcQrPayload({ ...payment, totalCents: 99_999_999_999 })?.split('\n')[7]).toBe(
      'EUR999999999.99',
    )
    expect(epcQrPayload({ ...payment, totalCents: 100_000_000_000 })).toBeNull()
  })
})

describe('the payment status of an Invoice', () => {
  const issued = { cancellationInvoice: false, cancelled: false, paidOn: null, dueOn: '2027-03-15' }

  it('is open until the Invoice is marked as paid, and overdue from the day after the due date', () => {
    expect(paymentStatus(issued, '2027-03-01')).toEqual({ status: 'open', overdue: false })
    expect(paymentStatus(issued, '2027-03-15')).toEqual({ status: 'open', overdue: false })
    expect(paymentStatus(issued, '2027-03-16')).toEqual({ status: 'open', overdue: true })
  })

  it('is paid and never overdue once a paid date is set', () => {
    expect(paymentStatus({ ...issued, paidOn: '2027-04-02' }, '2027-05-01')).toEqual({
      status: 'paid',
      overdue: false,
    })
  })

  it('is never overdue without a due date', () => {
    expect(paymentStatus({ ...issued, dueOn: null }, '2030-01-01')).toEqual({
      status: 'open',
      overdue: false,
    })
  })

  it('does not exist for a cancelled Invoice, paid or not, nor for a Cancellation Invoice', () => {
    expect(paymentStatus({ ...issued, cancelled: true }, '2027-05-01')).toBeNull()
    expect(
      paymentStatus({ ...issued, cancelled: true, paidOn: '2027-03-02' }, '2027-05-01'),
    ).toBeNull()
    expect(
      paymentStatus({ ...issued, cancellationInvoice: true, dueOn: null }, '2027-05-01'),
    ).toBeNull()
  })
})
