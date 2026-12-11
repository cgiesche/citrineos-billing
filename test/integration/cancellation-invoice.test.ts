import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayOf } from '../../src/server/billing/rules.ts'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, ApiRefusal, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp, timeZone } from '../support/app.ts'
import type { Browser } from '../support/browser.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { operatorMasterData } from '../support/operator.ts'
import { showsQrCode, textOf } from '../support/pdf.ts'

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

type Payment = { status: 'open' | 'paid'; overdue: boolean; paidOn: string | null; note: string }
type Invoice = {
  id: string
  state: 'draft' | 'issued' | 'cancelled'
  kind: 'invoice' | 'cancellationInvoice'
  number: string | null
  issuedOn: string | null
  issuedAt: string | null
  issuedBy: string | null
  dueOn: string | null
  period: { from: string; to: string }
  customer: { name: string; street: string; customerNumber: number; customerReference: string }
  operator: { name: string }
  lines: {
    transactionId: string
    quantity: string
    unitPrice: string
    flatFeeCents: number
    amountCents: number
  }[]
  totals: {
    grossCents: number
    vatCents: number
    netCents: number
    vatBreakdown: { rateBasisPoints: number; grossCents: number }[]
  }
  payment: Payment | null
  cancels: { id: string; number: string; issuedOn: string } | null
  cancellationReason: string | null
  cancelledBy: { id: string; number: string; issuedOn: string; reason: string } | null
}
type Listed = {
  id: string
  state: string
  kind: string
  number: string | null
  totalGrossCents: number
  payment: { status: string; overdue: boolean } | null
}

describe('Cancellation Invoice and payment status', () => {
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
    customerReference: 'Kostenstelle 4711',
  }

  /** A Draft holding the Transactions that started `from` to `to` days after the recorded one. */
  const draftOfDays = async (from: number, to = from) => {
    const { id } = await api.mutate<{ id: string }>('invoices.createDraft', {
      customerId,
      period: { from: citrineos.day(from), to: citrineos.day(to) },
    })
    return id
  }
  const issuedOfDays = async (from: number, to = from) => {
    const id = await draftOfDays(from, to)
    await api.mutate('invoices.issue', { id })
    return id
  }
  const invoice = (id: string) => api.query<Invoice>('invoices.get', { id })
  const listed = async (id: string) =>
    (await api.query<Listed[]>('invoices.list')).find((entry) => entry.id === id)
  const file = (id: string) =>
    t.app.inject({
      method: 'GET',
      url: `/files/invoices/${id}/invoice.pdf`,
      cookies: browser.cookies(),
    })
  /** Moves the clock; a session lasts 12 hours, so the User logs in again. */
  const advanceClock = async (milliseconds: number) => {
    t.advanceClock(milliseconds)
    await browser.get('/auth/login')
  }
  const refusal = async (call: Promise<unknown>) => {
    const error = await call.then(
      () => undefined,
      (thrown: unknown) => thrown,
    )
    expect(error).toBeInstanceOf(ApiRefusal)
    return (error as ApiRefusal).message
  }
  /** The stored row of an Invoice and its lines, as text, the PDF by its length and hash. */
  const storedRow = async (id: string) => {
    const { rows } = await t.database.pool.query(
      `SELECT (to_jsonb(i) - 'pdf')::text AS invoice, md5(i.pdf) AS pdf,
         (SELECT jsonb_agg(to_jsonb(l) - 'released' ORDER BY l.position)::text
            FROM invoice_lines l WHERE l.invoice_id = i.id) AS lines
       FROM invoices i WHERE i.id = $1`,
      [id],
    )
    return rows[0] as { invoice: string; pdf: string; lines: string }
  }

  beforeAll(async () => {
    // The clock of the test stands at 1 March 2027.
    t = await startTestApp({ citrineos: citrineos.reader })
    t.provider.signInAs(erika)
    browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)

    await api.mutate('sync.run')
    await api.mutate(
      'operator.save',
      operatorMasterData({ iban: 'DE89 3704 0044 0532 0130 00', bic: 'COBADEFFXXX' }),
    )
    customerId = (await api.mutate<{ id: string }>('customers.create', customer)).id
    const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
    const card = authorizations.find((authorization) => authorization.label === 'Testkarte Blau')
    await api.mutate('assignments.create', { customerId, authorizationId: card?.id })
    await api.mutate('priceVersions.create', { validFrom: citrineos.day(0), energyPrice: '0.5' })
  })
  afterAll(() => t.stop())

  describe('the payment status', () => {
    let id: string

    it('is open on an Invoice that was just issued, and a Draft has none', async () => {
      id = await draftOfDays(3)
      expect((await invoice(id)).payment).toBeNull()
      expect((await listed(id))?.payment).toBeNull()

      await api.mutate('invoices.issue', { id })

      expect(await invoice(id)).toMatchObject({
        state: 'issued',
        kind: 'invoice',
        dueOn: '2027-03-15',
        payment: { status: 'open', overdue: false, paidOn: null, note: '' },
      })
      expect(await listed(id)).toMatchObject({ payment: { status: 'open', overdue: false } })
    })

    it('cannot be set on a Draft', async () => {
      const draft = await draftOfDays(4)

      expect(
        await refusal(api.mutate('invoices.markPaid', { id: draft, paidOn: '2027-03-02' })),
      ).toBe('notAnIssuedInvoice')

      await api.mutate('invoices.deleteDraft', { id: draft })
    })

    it('is paid with a paid date and an optional note, set by hand', async () => {
      await api.mutate('invoices.markPaid', { id, paidOn: '2027-03-05' })
      expect((await invoice(id)).payment).toEqual({
        status: 'paid',
        overdue: false,
        paidOn: '2027-03-05',
        note: '',
      })

      await api.mutate('invoices.markPaid', { id, paidOn: '2027-03-06', note: ' bar bezahlt ' })
      expect((await invoice(id)).payment).toEqual({
        status: 'paid',
        overdue: false,
        paidOn: '2027-03-06',
        note: 'bar bezahlt',
      })
      expect(await listed(id)).toMatchObject({ payment: { status: 'paid', overdue: false } })
    })

    it('is reversible: an Invoice marked as open again has neither paid date nor note', async () => {
      await api.mutate('invoices.markOpen', { id })

      expect((await invoice(id)).payment).toEqual({
        status: 'open',
        overdue: false,
        paidOn: null,
        note: '',
      })
    })

    it('leaves the Invoice and its PDF as issued, and names no User', async () => {
      const before = await storedRow(id)
      await api.mutate('invoices.markPaid', { id, paidOn: '2027-03-06', note: 'Überweisung' })
      const after = await storedRow(id)

      const changed = (row: { invoice: string }) => {
        const { paid_on, payment_note, ...rest } = JSON.parse(row.invoice)
        return { paid_on, payment_note, rest }
      }
      expect(changed(after).rest).toEqual(changed(before).rest)
      expect(changed(after)).toMatchObject({ paid_on: '2027-03-06', payment_note: 'Überweisung' })
      expect(after.pdf).toBe(before.pdf)
      expect(after.lines).toBe(before.lines)
      await api.mutate('invoices.markOpen', { id })
    })

    it('hints at "overdue" from the day after the due date, while the Invoice is open', async () => {
      // To 15 March, the due date.
      await advanceClock(14 * dayMs)
      expect((await invoice(id)).payment).toMatchObject({ status: 'open', overdue: false })

      await advanceClock(dayMs)
      expect((await invoice(id)).payment).toMatchObject({ status: 'open', overdue: true })
      expect(await listed(id)).toMatchObject({ payment: { status: 'open', overdue: true } })

      await api.mutate('invoices.markPaid', { id, paidOn: '2027-03-16' })
      expect((await invoice(id)).payment).toMatchObject({ status: 'paid', overdue: false })
    })
  })

  describe('cancelling an issued Invoice', () => {
    let original: string
    let cancellation: string
    let before: Awaited<ReturnType<typeof storedRow>>
    let pdfBefore: Buffer
    let text: string

    beforeAll(async () => {
      // The clock stands at 16 March 2027.
      original = await issuedOfDays(1, 2)
      await api.mutate('invoices.markPaid', { id: original, paidOn: '2027-03-16', note: 'bar' })
      before = await storedRow(original)
      pdfBefore = (await file(original)).rawPayload

      // Master data corrected since: the Cancellation Invoice repeats what the original froze.
      await api.mutate('customers.update', {
        id: customerId,
        ...customer,
        street: 'Neue Gasse 2',
        customerReference: 'Kostenstelle 9999',
      })
      await api.mutate(
        'operator.save',
        operatorMasterData({ companyName: 'Ladepark Neu GmbH', iban: '', bic: '' }),
      )
      await advanceClock(4 * dayMs)
    })

    it('needs a reason', async () => {
      for (const reason of ['', '   '])
        await expect(api.mutate('invoices.cancel', { id: original, reason })).rejects.toMatchObject(
          { code: 'BAD_REQUEST' },
        )
      await expect(api.mutate('invoices.cancel', { id: original })).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      })
      expect((await invoice(original)).state).toBe('issued')
    })

    it('is refused for a Draft', async () => {
      const draft = await draftOfDays(4)

      expect(await refusal(api.mutate('invoices.cancel', { id: draft, reason: 'Test' }))).toBe(
        'notAnIssuedInvoice',
      )

      await api.mutate('invoices.deleteDraft', { id: draft })
    })

    it('issues the Cancellation Invoice at once, with the next number of the Invoice range, naming User and time', async () => {
      const result = await api.mutate<{ id: string }>('invoices.cancel', {
        id: original,
        reason: ' Falscher Tarif ',
      })
      cancellation = result.id

      expect(await invoice(cancellation)).toMatchObject({
        state: 'issued',
        kind: 'cancellationInvoice',
        // The payment status test issued RE-2027-0001, the original is RE-2027-0002.
        number: 'RE-2027-0003',
        issuedOn: '2027-03-20',
        issuedAt: '2027-03-20T08:00:00.000Z',
        issuedBy: 'Erika Mustermann',
        cancels: { id: original, number: 'RE-2027-0002', issuedOn: '2027-03-16' },
        cancellationReason: 'Falscher Tarif',
        cancelledBy: null,
      })
    })

    it('repeats the lines and totals of the original with negated amounts', async () => {
      const [was, is] = [await invoice(original), await invoice(cancellation)]

      expect(was.lines.map((line) => line.amountCents)).toEqual([500, 500])
      expect(is.lines).toEqual(was.lines.map((line) => ({ ...line, amountCents: -500 })))
      expect(was.totals).toMatchObject({ grossCents: 1000, vatCents: 160, netCents: 840 })
      expect(is.totals).toEqual({
        grossCents: -1000,
        vatCents: -160,
        netCents: -840,
        vatBreakdown: [
          {
            category: 'S',
            rateBasisPoints: 1900,
            grossCents: -1000,
            vatCents: -160,
            netCents: -840,
          },
        ],
      })
    })

    it('repeats what the original froze, not the master data of today', async () => {
      const [was, is] = [await invoice(original), await invoice(cancellation)]

      expect(is.customer).toEqual(was.customer)
      expect(is.customer).toMatchObject({
        street: 'Heidestraße 17',
        customerReference: 'Kostenstelle 4711',
      })
      expect(is.operator).toEqual(was.operator)
      expect(is.operator.name).toBe('Ladepark Musterhof GmbH')
      expect(is.period).toEqual(was.period)

      const { rows } = await t.database.pool.query(
        `SELECT c.jurisdiction = o.jurisdiction AND c.time_zone = o.time_zone
             AND c.currency = o.currency AND c.tax_regime = o.tax_regime
             AND c.price_kind = o.price_kind AND c.stations = o.stations
             AND c.seller = o.seller AND c.buyer = o.buyer
             AND c.logo_id IS NOT DISTINCT FROM o.logo_id AS repeated,
           c.due_on, c.payment_term_days, c.pdf_sha256 = encode(sha256(c.pdf), 'hex') AS hashed
         FROM invoices c JOIN invoices o ON o.id = c.cancels_invoice_id WHERE c.id = $1`,
        [cancellation],
      )
      expect(rows[0]).toEqual({
        repeated: true,
        due_on: null,
        payment_term_days: null,
        hashed: true,
      })
    })

    it('stores the PDF of the Cancellation Invoice: the sentence of section 13.4, negated amounts, no payment block', async () => {
      const response = await file(cancellation)
      text = await textOf(response.rawPayload)

      expect(response.statusCode).toBe(200)
      expect(response.headers['content-disposition']).toBe(
        'inline; filename="Stornorechnung-RE-2027-0003.pdf"',
      )
      expect(text).toContain('Stornorechnung')
      expect(text).toContain('Rechnungsnummer RE-2027-0003')
      expect(text).toContain('Rechnungsdatum 20.03.2027')
      expect(text).toContain(
        'Stornorechnung zur Rechnung Nr. RE-2027-0002 vom 16.03.2027. Sie hebt die genannte Rechnung vollständig auf.',
      )
      expect(text.split('-5,00 €').length - 1).toBe(2)
      expect(text).toContain('Gesamtbetrag (brutto) -10,00 €')
      expect(text).toContain('darin enthaltene Umsatzsteuer (19 %) -1,60 €')
      expect(text).toContain('Nettobetrag -8,40 €')
      for (const absent of ['Zahlbar', 'IBAN', 'Verwendungszweck', 'Falscher Tarif'])
        expect(text).not.toContain(absent)
      expect(showsQrCode(response.rawPayload)).toBe(false)
      expect(text).not.toMatch(/gutschrift/i)
    })

    it('prints the frozen Customer and Operator, the Customer Number, the Customer Reference and the Billing Period', async () => {
      const was = await invoice(original)

      expect(text).toContain('Ladepark Musterhof GmbH')
      expect(text).not.toContain('Ladepark Neu GmbH')
      expect(text).toContain('Heidestraße 17')
      expect(text).not.toContain('Neue Gasse 2')
      expect(text).toContain(`Kundennummer ${was.customer.customerNumber}`)
      expect(text).toContain('Ihr Zeichen Kostenstelle 4711')
      expect(text).toContain('Abrechnungszeitraum')
      expect(text).toContain('Ladestationen')
    })

    it('leaves the original Invoice and its PDF unchanged and readable, shown as cancelled', async () => {
      const after = await storedRow(original)
      expect(after).toEqual(before)
      expect((await file(original)).rawPayload.equals(pdfBefore)).toBe(true)

      expect(await invoice(original)).toMatchObject({
        state: 'cancelled',
        kind: 'invoice',
        number: 'RE-2027-0002',
        totals: { grossCents: 1000 },
        cancels: null,
        cancelledBy: {
          id: cancellation,
          number: 'RE-2027-0003',
          issuedOn: '2027-03-20',
          reason: 'Falscher Tarif',
        },
      })
      expect(await listed(original)).toMatchObject({ state: 'cancelled', kind: 'invoice' })
      expect(await listed(cancellation)).toMatchObject({
        state: 'issued',
        kind: 'cancellationInvoice',
        totalGrossCents: -1000,
      })
    })

    it('has no payment status, and the cancelled Invoice is neither open nor overdue', async () => {
      // Long past any due date.
      await advanceClock(60 * dayMs)

      expect((await invoice(original)).payment).toBeNull()
      expect((await invoice(cancellation)).payment).toBeNull()
      expect((await listed(original))?.payment).toBeNull()
      expect((await listed(cancellation))?.payment).toBeNull()
      for (const id of [original, cancellation]) {
        expect(await refusal(api.mutate('invoices.markPaid', { id, paidOn: '2027-03-21' }))).toBe(
          'noPaymentStatus',
        )
        expect(await refusal(api.mutate('invoices.markOpen', { id }))).toBe('noPaymentStatus')
      }
    })

    it('makes the Transactions of the original Uninvoiced Transactions again, which can be dismissed and restored', async () => {
      const ids = (await invoice(original)).lines.map((line) => line.transactionId)
      const conditions = async () => {
        const all = await api.query<{ id: string; condition: string }[]>('transactions.list')
        return ids.map((id) => all.find((transaction) => transaction.id === id)?.condition)
      }

      expect(await conditions()).toEqual(['uninvoiced', 'uninvoiced'])

      await api.mutate('transactions.dismiss', { id: ids[0], reason: 'Testfahrt' })
      expect(await conditions()).toEqual(['dismissed', 'uninvoiced'])
      await api.mutate('transactions.restore', { id: ids[0] })
      expect(await conditions()).toEqual(['uninvoiced', 'uninvoiced'])
    })

    it('cannot be done twice', async () => {
      expect(
        await refusal(api.mutate('invoices.cancel', { id: original, reason: 'Noch einmal' })),
      ).toBe('invoiceAlreadyCancelled')
    })

    it('is refused for a Cancellation Invoice', async () => {
      expect(
        await refusal(api.mutate('invoices.cancel', { id: cancellation, reason: 'Doch nicht' })),
      ).toBe('cancellationInvoiceCannotBeCancelled')
    })

    it('uses up no number when it is refused', async () => {
      const next = await issuedOfDays(4)

      expect((await invoice(next)).number).toBe('RE-2027-0004')
    })

    it('releases the Transactions of the original: a new Draft holds them and can be issued', async () => {
      const was = await invoice(original)
      const draft = await draftOfDays(1, 2)

      const again = await invoice(draft)
      expect(again.lines.map((line) => line.transactionId)).toEqual(
        was.lines.map((line) => line.transactionId),
      )
      // The Draft follows the master data of today.
      expect(again.customer.street).toBe('Neue Gasse 2')

      await api.mutate('invoices.issue', { id: draft })
      expect(await invoice(draft)).toMatchObject({ state: 'issued', number: 'RE-2027-0005' })
      // Now a second Invoice holds them: no further Draft gets them.
      expect(await refusal(draftOfDays(1, 2))).toBe('noTransactionsForDraft')
    })
  })

  describe('the database', () => {
    const rejects = (statement: string, values: unknown[] = []) =>
      expect(t.database.pool.query(statement, values)).rejects.toThrow()
    const idOf = async (number: string) => {
      const { rows } = await t.database.pool.query(`SELECT id FROM invoices WHERE number = $1`, [
        number,
      ])
      return rows[0].id as string
    }
    const asCancellationOf = (id: string) =>
      t.database.pool.query(
        `INSERT INTO invoices (customer_id, period_from, period_to, created_at, cancels_invoice_id, cancellation_reason)
         SELECT customer_id, period_from, period_to, now(), id, 'direkt' FROM invoices WHERE id = $1`,
        [id],
      )

    it('lets nothing of an issued Invoice change but its payment status', async () => {
      const id = await idOf('RE-2027-0004')

      await rejects(`UPDATE invoices SET total_gross_cents = 1 WHERE id = $1`, [id])
      await rejects(`UPDATE invoices SET pdf = '\\x00' WHERE id = $1`, [id])
      await rejects(`UPDATE invoices SET cancels_invoice_id = NULL, number = 'X' WHERE id = $1`, [
        id,
      ])
      await rejects(`DELETE FROM invoices WHERE id = $1`, [id])
      await rejects(`UPDATE invoice_lines SET amount_cents = 1 WHERE invoice_id = $1`, [id])
      // No line is released without a Cancellation Invoice.
      await rejects(`UPDATE invoice_lines SET released = true WHERE invoice_id = $1`, [id])
    })

    it('lets neither a cancelled Invoice nor a Cancellation Invoice be cancelled', async () => {
      await expect(asCancellationOf(await idOf('RE-2027-0002'))).rejects.toThrow()
      await expect(asCancellationOf(await idOf('RE-2027-0003'))).rejects.toThrow()
    })

    it('gives a Cancellation Invoice no payment status and lets no released line hold again', async () => {
      await rejects(`UPDATE invoices SET paid_on = '2027-03-21' WHERE number = 'RE-2027-0003'`)
      await rejects(`UPDATE invoice_lines SET released = false WHERE invoice_id = $1`, [
        await idOf('RE-2027-0002'),
      ])
    })
  })
})
