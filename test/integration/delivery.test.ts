import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { smtpMailer } from '../../src/server/delivery/mailer.ts'
import { type Api, ApiRefusal, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp } from '../support/app.ts'
import type { Browser } from '../support/browser.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { type FakeSmtpServer, startFakeSmtpServer } from '../support/fake-smtp.ts'
import { operatorMasterData } from '../support/operator.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

type Row = Record<string, unknown>

/**
 * The recorded CitrineOS with its OCPP 1.6 Transaction moved to 11 December
 * 2026 (7.250 kWh), and more of the same Authorization: 10 November 2026 (4
 * kWh), 20 December 2026 (20 kWh) and 15 January 2027 (10 kWh).
 */
function winterCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Row
  recorded.startTime = '2026-12-11T03:13:16.000Z'
  recorded.endTime = '2026-12-11T04:43:16.000Z'
  const charge = (id: number, day: string, meterStartWh: number, wh: number) => {
    tables.Transactions.push({
      ...recorded,
      id,
      transactionId: String(id),
      startTime: `${day}T10:00:00.000Z`,
      endTime: `${day}T12:00:00.000Z`,
      totalKwh: wh / 1000,
      StartTransaction: { meterStart: meterStartWh },
      StopTransaction: { meterStop: meterStartWh + wh, idTokenValue: null },
    })
  }
  charge(69, '2026-11-10', 1_400_000, 4_000)
  charge(70, '2026-12-20', 1_507_250, 20_000)
  charge(71, '2027-01-15', 1_527_250, 10_000)
  return citrineosAdapter(fakeHasura('2.1.0', tables).transport)
}

type Delivery = {
  id: string
  channel: 'email' | 'download'
  at: string
  by: string
  recipients: string[] | null
  bcc: string | null
  outcome: 'accepted' | 'failed' | null
  serverResponse: string | null
  messageId: string | null
}
type Deliveries = {
  deliveries: Delivery[]
  notYetSent: boolean
  emailBlockedBy: 'cancelled' | 'withdrawn' | 'customerArchived' | null
  customerEmail: string | null
}
type Ref = { kind: 'invoice' | 'chargingReceipt'; id: string }
type SendAllEntry = Ref & {
  type: string
  number: string
  customerName: string
  recipient: string | null
}
type SendAllResult = SendAllEntry & { outcome: string; serverResponse: string | null }

async function refusalOf(call: Promise<unknown>) {
  const error = await call.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  if (!(error instanceof ApiRefusal)) throw new Error('the API did not refuse')
  return error.message
}

const from = 'billing@example.test'
const hour = 60 * 60 * 1000

describe('Delivery', () => {
  let smtp: FakeSmtpServer
  let t: TestApp
  let browser: Browser
  let api: Api
  /** Erika Mustermann, with an email address: the Invoice for November 2026, RE-2027-0001. */
  let novemberInvoice: Ref
  /** Bernd Beispiel, with an email address: the Charging Receipt for December 2026, LB-2027-0001. */
  let decemberReceipt: Ref
  /** Clara Example, without an email address, documents in English: the Invoice for January 2027, RE-2027-0002. */
  let januaryInvoice: Ref
  let justIssued: Ref[]

  const of = (document: Ref) => api.query<Deliveries>('deliveries.of', document)
  const send = (document: Ref, recipients: string[]) =>
    api.mutate<Delivery>('deliveries.send', { ...document, recipients })
  const pathOf = (document: Ref) =>
    document.kind === 'invoice'
      ? `/files/invoices/${document.id}/invoice.pdf`
      : `/files/charging-receipts/${document.id}/charging-receipt.pdf`
  const file = (document: Ref, download = false) =>
    t.app.inject({
      method: 'GET',
      url: `${pathOf(document)}${download ? '?download' : ''}`,
      cookies: browser.cookies(),
    })
  const sql = (text: string, values: unknown[] = []) => t.database.pool.query(text, values)
  const lastMail = () => {
    const mail = smtp.received.at(-1)
    if (!mail) throw new Error('the mail server took no message')
    return mail
  }
  const saveSettings = (settings: Record<string, unknown> = {}) =>
    api.mutate('deliveries.saveSettings', {
      replyTo: '',
      bcc: '',
      signatures: { de: '', en: '' },
      ...settings,
    })

  beforeAll(async () => {
    smtp = await startFakeSmtpServer()
    // 20 January 2027. The mail server gets half a second to answer.
    t = await startTestApp({
      citrineos: winterCitrineos(),
      startAt: new Date('2027-01-20T08:00:00Z'),
      mailer: smtpMailer(
        { host: smtp.host, port: smtp.port, user: undefined, password: undefined, from },
        500,
      ),
    })
    t.provider.signInAs(erika)
    browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)
    await api.mutate('sync.run')
    await api.mutate('operator.save', operatorMasterData())
    await api.mutate('priceVersions.create', { validFrom: '2026-11-01', energyPrice: '0.5' })

    const address = { street: 'Heidestraße 17', postalCode: '51147', city: 'Köln', country: 'DE' }
    const customer = async (data: Record<string, unknown>) =>
      (
        await api.mutate<{ id: string }>('customers.create', {
          kind: 'private',
          ...address,
          ...data,
        })
      ).id
    const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
    const authorizationId = authorizations.find((each) => each.label === 'Testkarte Blau')?.id
    const assign = async (customerId: string, period: Record<string, unknown>) =>
      (
        await api.mutate<{ id: string }>('assignments.create', {
          customerId,
          authorizationId,
          ...period,
        })
      ).id

    const erikaId = await customer({ name: 'Erika Mustermann', email: 'kundin@example.test' })
    await assign(erikaId, { validFrom: '2026-11-01', validTo: '2026-11-30' })
    const berndId = await customer({
      name: 'Bernd Beispiel',
      email: 'bernd@example.test',
      defaultBillingMode: 'receiptOnly',
    })
    const berndsAssignment = await assign(berndId, {
      validFrom: '2026-12-01',
      validTo: '2026-12-31',
      costBasis: { method: 'strompreispauschale' },
      vehicleReference: 'K-BB 1234 E',
    })
    const claraId = await customer({ name: 'Clara Example', documentLanguage: 'en' })
    await assign(claraId, { validFrom: '2027-01-01' })

    const invoiceFor = async (customerId: string, period: { from: string; to: string }) => {
      const { id } = await api.mutate<{ id: string }>('invoices.createDraft', {
        customerId,
        period,
      })
      await api.mutate('invoices.issue', { id })
      return { kind: 'invoice' as const, id }
    }
    novemberInvoice = await invoiceFor(erikaId, { from: '2026-11-01', to: '2026-11-30' })
    const { ids } = await api.mutate<{ ids: string[] }>('chargingReceipts.createDrafts', {
      assignmentId: berndsAssignment,
      period: { from: '2026-12-01', to: '2026-12-31' },
    })
    decemberReceipt = { kind: 'chargingReceipt', id: ids[0] as string }
    await api.mutate('chargingReceipts.issue', { id: decemberReceipt.id })
    januaryInvoice = await invoiceFor(claraId, { from: '2027-01-01', to: '2027-01-19' })
    justIssued = [novemberInvoice, decemberReceipt, januaryInvoice]
  })

  afterAll(async () => {
    await t.stop()
    await smtp.stop()
  })

  it('says that the instance sends email, and from which address', async () => {
    expect(await api.query('deliveries.email')).toEqual({ from })
  })

  describe('a document that was just issued', () => {
    it('is not yet sent, and has no Delivery', async () => {
      expect(await of(novemberInvoice)).toEqual({
        deliveries: [],
        notYetSent: true,
        emailBlockedBy: null,
        customerEmail: 'kundin@example.test',
      })
      expect(await of(januaryInvoice)).toMatchObject({ notYetSent: true, customerEmail: null })
    })

    it('records nothing when its PDF is viewed in the application', async () => {
      const viewed = await file(novemberInvoice)

      expect(viewed.statusCode).toBe(200)
      expect(viewed.headers['content-disposition']).toBe(
        'inline; filename="Rechnung-RE-2027-0001.pdf"',
      )
      expect(await of(novemberInvoice)).toMatchObject({ deliveries: [], notYetSent: true })
    })
  })

  describe('"Send all"', () => {
    it('lists the documents just issued with the recipient of each, download-only without an address', async () => {
      const list = await api.query<SendAllEntry[]>('deliveries.sendAllList', {
        documents: justIssued,
      })

      expect(list).toEqual([
        {
          ...decemberReceipt,
          type: 'chargingReceipt',
          number: 'LB-2027-0001',
          customerName: 'Bernd Beispiel',
          recipient: 'bernd@example.test',
        },
        {
          ...novemberInvoice,
          type: 'invoice',
          number: 'RE-2027-0001',
          customerName: 'Erika Mustermann',
          recipient: 'kundin@example.test',
        },
        {
          ...januaryInvoice,
          type: 'invoice',
          number: 'RE-2027-0002',
          customerName: 'Clara Example',
          recipient: null,
        },
      ])
      expect(smtp.received).toHaveLength(0)
    })

    it('sends one after another, goes on after a failure and skips a document without an address', async () => {
      smtp.unknownRecipients.add('bernd@example.test')

      const results = await api.mutate<SendAllResult[]>('deliveries.sendAll', {
        documents: justIssued,
      })

      smtp.unknownRecipients.clear()
      expect(results.map(({ number, outcome }) => [number, outcome])).toEqual([
        ['LB-2027-0001', 'failed'],
        ['RE-2027-0001', 'accepted'],
        ['RE-2027-0002', 'skipped'],
      ])
      expect(results[0]?.serverResponse).toContain('550 5.1.1 Recipient address rejected')
      expect(smtp.received.map((mail) => mail.envelope.to)).toEqual([['kundin@example.test']])
      expect(await of(decemberReceipt)).toMatchObject({
        notYetSent: true,
        deliveries: [{ channel: 'email', outcome: 'failed', recipients: ['bernd@example.test'] }],
      })
      expect(await of(novemberInvoice)).toMatchObject({
        notYetSent: false,
        deliveries: [{ channel: 'email', outcome: 'accepted' }],
      })
      expect((await of(januaryInvoice)).deliveries).toEqual([])
    })

    it('no longer covers a document that is sent', async () => {
      const list = await api.query<SendAllEntry[]>('deliveries.sendAllList', {
        documents: justIssued,
      })

      expect(list.map((entry) => entry.number)).toEqual(['LB-2027-0001', 'RE-2027-0002'])
    })
  })

  describe('an emailed Delivery', () => {
    it('is one plain-text email with the PDF attached, from the company at the configured address', async () => {
      const mail = lastMail()
      const stored = await file(novemberInvoice)

      expect(mail.envelope).toEqual({ from, to: ['kundin@example.test'] })
      expect(mail.headers.from).toBe(`Ladepark Musterhof GmbH <${from}>`)
      expect(mail.headers.to).toBe('kundin@example.test')
      // Without the setting, replies go to the From address.
      expect(mail.headers['reply-to']).toBeUndefined()
      expect(mail.headers.subject).toBe('Rechnung RE-2027-0001')
      expect(mail.bodies).toEqual([
        {
          contentType: 'text/plain',
          text: [
            'Guten Tag,',
            '',
            'im Anhang erhalten Sie die Rechnung RE-2027-0001 für den Zeitraum 01.11.2026 bis 30.11.2026 als PDF.',
            '',
            'Rechnungsbetrag: 2,00 €',
            'Fällig am: 03.02.2027',
            '',
            'Mit freundlichen Grüßen',
            '',
            // No signature is written: company name, address and the address replies go to.
            'Ladepark Musterhof GmbH',
            'Musterstraße 1',
            '12345 Musterstadt',
            from,
            '',
          ].join('\n'),
        },
      ])
      expect(mail.attachments).toHaveLength(1)
      expect(mail.attachments[0]).toMatchObject({
        fileName: 'Rechnung-RE-2027-0001.pdf',
        contentType: 'application/pdf',
      })
      expect(mail.attachments[0]?.content.equals(stored.rawPayload)).toBe(true)
      // No HTML, no link to the document, and the Customer Number nowhere.
      expect(mail.raw).not.toMatch(/text\/html|https?:\/\//)
      expect(mail.raw).not.toMatch(/Kundennummer|Customer number/i)
    })

    it('records time, User, recipients, outcome, the answer of the server and the message ID', async () => {
      const [delivery] = (await of(novemberInvoice)).deliveries

      expect(delivery).toEqual({
        id: expect.any(String),
        channel: 'email',
        at: '2027-01-20T08:00:00.000Z',
        by: 'Erika Mustermann',
        recipients: ['kundin@example.test'],
        bcc: null,
        outcome: 'accepted',
        serverResponse: expect.stringContaining('250 2.0.0 Ok: queued as FAKE1'),
        messageId: lastMail().headers['message-id'],
      })
      expect(delivery?.messageId).toMatch(/^<[^@]+@example\.test>$/)
    })

    it('goes to the addresses the User gave for this one send', async () => {
      const delivery = await send(novemberInvoice, [
        'privat@example.test',
        'steuerberatung@example.test',
      ])

      expect(delivery).toMatchObject({
        outcome: 'accepted',
        recipients: ['privat@example.test', 'steuerberatung@example.test'],
      })
      expect(lastMail().envelope.to).toEqual(['privat@example.test', 'steuerberatung@example.test'])
      // The Customer keeps the address it had.
      expect((await of(novemberInvoice)).customerEmail).toBe('kundin@example.test')
      // Resending is always possible: every attempt is a Delivery of its own.
      expect((await of(novemberInvoice)).deliveries).toHaveLength(2)
    })

    it('needs an address, and only takes addresses', async () => {
      await expect(send(novemberInvoice, [])).rejects.toThrow()
      await expect(send(novemberInvoice, ['no address'])).rejects.toThrow()
      expect((await of(novemberInvoice)).deliveries).toHaveLength(2)
    })

    it('is in the language frozen on the document', async () => {
      const delivery = await send(januaryInvoice, ['clara@example.test'])

      const mail = lastMail()
      expect(delivery.outcome).toBe('accepted')
      expect(mail.headers.subject).toBe('Invoice RE-2027-0002')
      expect(mail.bodies[0]?.text).toContain(
        'please find attached Invoice RE-2027-0002 for the period 1 Jan 2027 to 19 Jan 2027 as a PDF.\n\nInvoice total: €5.00\nDue on: 3 Feb 2027',
      )
      expect(mail.attachments[0]?.fileName).toBe('Invoice-RE-2027-0002.pdf')
    })
  })

  describe('the email settings', () => {
    it('are empty at first, and show the signature that is generated', async () => {
      expect(await api.query('deliveries.settings')).toEqual({
        replyTo: '',
        bcc: '',
        signatures: { de: '', en: '' },
        generatedSignatures: {
          de: `Ladepark Musterhof GmbH\nMusterstraße 1\n12345 Musterstadt\n${from}`,
          en: `Ladepark Musterhof GmbH\nMusterstraße 1\n12345 Musterstadt\n${from}`,
        },
      })
    })

    it('take only addresses for Reply-To and BCC', async () => {
      await expect(saveSettings({ replyTo: 'no address' })).rejects.toThrow()
      await expect(saveSettings({ bcc: 'no address' })).rejects.toThrow()
    })

    it('set Reply-To, a BCC address that receives every email, and one signature per language', async () => {
      await saveSettings({
        replyTo: 'service@example.test',
        bcc: 'archiv@example.test',
        signatures: { de: 'Ihr Ladepark-Team\nTelefon 01234 567890', en: '' },
      })
      t.advanceClock(hour)

      const german = await send(novemberInvoice, ['kundin@example.test'])

      let mail = lastMail()
      expect(german).toMatchObject({
        at: '2027-01-20T09:00:00.000Z',
        recipients: ['kundin@example.test'],
        bcc: 'archiv@example.test',
      })
      expect(mail.envelope.to).toEqual(['kundin@example.test', 'archiv@example.test'])
      // A BCC address is on the envelope only.
      expect(mail.raw).not.toContain('archiv@example.test')
      expect(mail.headers['reply-to']).toBe('service@example.test')
      expect(mail.bodies[0]?.text).toMatch(
        /Mit freundlichen Grüßen\n\nIhr Ladepark-Team\nTelefon 01234 567890\n$/,
      )

      // No English signature is written: the generated one names the Reply-To address.
      await send(januaryInvoice, ['clara@example.test'])
      mail = lastMail()
      expect(mail.bodies[0]?.text).toMatch(
        /Kind regards\n\nLadepark Musterhof GmbH\nMusterstraße 1\n12345 Musterstadt\nservice@example\.test\n$/,
      )
      await saveSettings()
    })

    it('send a test email to the logged-in User, which is no Delivery', async () => {
      const before = await sql('SELECT count(*)::int AS count FROM deliveries')

      const result = await api.mutate('deliveries.sendTestEmail', { language: 'en' })

      const mail = lastMail()
      expect(result).toEqual({
        recipient: 'erika@example.test',
        accepted: true,
        serverResponse: expect.stringContaining('250 2.0.0 Ok'),
      })
      expect(mail.envelope.to).toEqual(['erika@example.test'])
      expect(mail.headers.from).toBe(`Ladepark Musterhof GmbH <${from}>`)
      expect(mail.headers.subject).toBe('Test email from billing')
      expect(mail.attachments).toEqual([])
      expect(await sql('SELECT count(*)::int AS count FROM deliveries')).toMatchObject({
        rows: before.rows,
      })
    })

    it('say so when the mail server refuses the test email', async () => {
      smtp.behave('refuse')

      const result = await api.mutate('deliveries.sendTestEmail', { language: 'de' })

      smtp.behave('accept')
      expect(result).toMatchObject({
        accepted: false,
        serverResponse: expect.stringContaining('554 5.7.1 Message refused by policy'),
      })
    })
  })

  describe('a failure', () => {
    it('is a Delivery with the error of the mail server, and the document stays not yet sent', async () => {
      smtp.behave('refuse')
      const taken = smtp.received.length

      const delivery = await send(decemberReceipt, ['bernd@example.test'])

      smtp.behave('accept')
      expect(delivery).toMatchObject({
        channel: 'email',
        outcome: 'failed',
        recipients: ['bernd@example.test'],
        serverResponse: expect.stringContaining('554 5.7.1 Message refused by policy'),
        messageId: expect.stringMatching(/^<.+>$/),
      })
      expect(smtp.received).toHaveLength(taken)
      expect(await of(decemberReceipt)).toMatchObject({ notYetSent: true })
    })

    it('is what a mail server that does not answer in time ends in, after one attempt', async () => {
      smtp.behave('hang')
      const before = (await of(decemberReceipt)).deliveries.length
      const started = Date.now()

      const delivery = await send(decemberReceipt, ['bernd@example.test'])

      smtp.behave('accept')
      expect(Date.now() - started).toBeLessThan(5000)
      expect(delivery).toMatchObject({ outcome: 'failed' })
      expect(delivery.serverResponse).toMatch(/time/i)
      // One attempt, and no retry behind the User's back.
      const after = await of(decemberReceipt)
      expect(after.deliveries).toHaveLength(before + 1)
      expect(after.notYetSent).toBe(true)
    })

    it('is followed by an accepted Delivery when the User sends again', async () => {
      const delivery = await send(decemberReceipt, ['bernd@example.test'])

      const mail = lastMail()
      expect(delivery.outcome).toBe('accepted')
      expect(mail.headers.subject).toBe('Ladebeleg LB-2027-0001')
      expect(mail.bodies[0]?.text).toContain(
        'im Anhang erhalten Sie den Ladebeleg LB-2027-0001 für den Zeitraum 01.12.2026 bis 31.12.2026 als PDF.',
      )
      expect(mail.attachments[0]?.fileName).toBe('Ladebeleg-LB-2027-0001.pdf')
      const all = await of(decemberReceipt)
      expect(all.notYetSent).toBe(false)
      expect(all.deliveries.map((each) => each.outcome)).toEqual([
        'failed',
        'failed',
        'failed',
        'accepted',
      ])
    })
  })

  describe('the explicit "Download"', () => {
    it('hands the stored PDF over under the name of its language and records a download Delivery', async () => {
      const stored = await file(januaryInvoice)
      const before = (await of(januaryInvoice)).deliveries.length
      t.advanceClock(hour)

      const downloaded = await file(januaryInvoice, true)

      expect(downloaded.statusCode).toBe(200)
      expect(downloaded.headers['content-disposition']).toBe(
        'attachment; filename="Invoice-RE-2027-0002.pdf"',
      )
      expect(downloaded.rawPayload.equals(stored.rawPayload)).toBe(true)
      const all = (await of(januaryInvoice)).deliveries
      expect(all).toHaveLength(before + 1)
      expect(all.at(-1)).toEqual({
        id: expect.any(String),
        channel: 'download',
        at: '2027-01-20T10:00:00.000Z',
        by: 'Erika Mustermann',
        recipients: null,
        bcc: null,
        outcome: null,
        serverResponse: null,
        messageId: null,
      })
    })

    it('makes a document count as sent that was never emailed', async () => {
      const { rows } = await sql(
        `SELECT count(*) FILTER (WHERE channel = 'download')::int AS downloads,
           count(*) FILTER (WHERE outcome = 'accepted')::int AS accepted
         FROM deliveries WHERE invoice_id = $1`,
        [januaryInvoice.id],
      )
      expect(rows[0].downloads).toBe(1)
      expect((await of(januaryInvoice)).notYetSent).toBe(false)
    })

    it('needs a session, and an issued document', async () => {
      const anonymous = await t.app.inject({
        method: 'GET',
        url: `${pathOf(novemberInvoice)}?download`,
      })
      expect(anonymous.statusCode).toBe(401)

      const unknown = await file(
        { kind: 'invoice', id: '00000000-0000-4000-8000-000000000000' },
        true,
      )
      expect(unknown.statusCode).toBe(404)
    })
  })

  describe('the limits', () => {
    let cancellationInvoice: Ref

    it('keep a cancelled Invoice from being emailed, while it stays downloadable', async () => {
      const { id } = await api.mutate<{ id: string }>('invoices.cancel', {
        id: novemberInvoice.id,
        reason: 'Falscher Zeitraum',
      })
      cancellationInvoice = { kind: 'invoice', id }
      const taken = smtp.received.length

      expect(await refusalOf(send(novemberInvoice, ['kundin@example.test']))).toBe(
        'cancelledInvoiceNotEmailed',
      )

      expect(smtp.received).toHaveLength(taken)
      expect(await of(novemberInvoice)).toMatchObject({ emailBlockedBy: 'cancelled' })
      const downloaded = await file(novemberInvoice, true)
      expect(downloaded.statusCode).toBe(200)
      expect((await of(novemberInvoice)).deliveries.at(-1)).toMatchObject({ channel: 'download' })
    })

    it('let the Cancellation Invoice be emailed, naming the Invoice it cancels', async () => {
      expect(await of(cancellationInvoice)).toMatchObject({
        notYetSent: true,
        emailBlockedBy: null,
        customerEmail: 'kundin@example.test',
      })

      const delivery = await send(cancellationInvoice, ['kundin@example.test'])

      const mail = lastMail()
      expect(delivery.outcome).toBe('accepted')
      expect(mail.headers.subject).toBe('Stornorechnung RE-2027-0003')
      expect(mail.bodies[0]?.text).toContain(
        'im Anhang erhalten Sie die Stornorechnung RE-2027-0003 für den Zeitraum 01.11.2026 bis 30.11.2026 als PDF.\n\nSie storniert die Rechnung RE-2027-0001 vom 20.01.2027.',
      )
      expect(mail.bodies[0]?.text).not.toContain('€')
      expect(mail.attachments[0]?.fileName).toBe('Stornorechnung-RE-2027-0003.pdf')
    })

    it('keep a cancelled Invoice out of "Send all"', async () => {
      const list = await api.query<SendAllEntry[]>('deliveries.sendAllList', {
        documents: [novemberInvoice],
      })
      expect(list).toEqual([])
    })

    it('keep a withdrawn Charging Receipt from being emailed, while it stays downloadable', async () => {
      await api.mutate('chargingReceipts.withdraw', {
        id: decemberReceipt.id,
        reason: 'Falsches Kennzeichen',
      })
      const taken = smtp.received.length

      expect(await refusalOf(send(decemberReceipt, ['bernd@example.test']))).toBe(
        'withdrawnChargingReceiptNotEmailed',
      )

      expect(smtp.received).toHaveLength(taken)
      expect(await of(decemberReceipt)).toMatchObject({ emailBlockedBy: 'withdrawn' })
      const downloaded = await file(decemberReceipt, true)
      expect(downloaded.statusCode).toBe(200)
      expect(downloaded.headers['content-disposition']).toBe(
        'attachment; filename="Ladebeleg-LB-2027-0001.pdf"',
      )
    })

    it('keep the documents of an Archived Customer from being emailed, while they stay downloadable', async () => {
      const { rows } = await sql(`SELECT id FROM customers WHERE name = 'Clara Example'`)
      await api.mutate('customers.archive', { id: rows[0].id })
      const taken = smtp.received.length

      expect(await refusalOf(send(januaryInvoice, ['clara@example.test']))).toBe(
        'archivedCustomerNotEmailed',
      )

      expect(smtp.received).toHaveLength(taken)
      expect(await of(januaryInvoice)).toMatchObject({ emailBlockedBy: 'customerArchived' })
      expect((await file(januaryInvoice, true)).statusCode).toBe(200)
      // Restored, its documents can be emailed again.
      await api.mutate('customers.restore', { id: rows[0].id })
      expect(await of(januaryInvoice)).toMatchObject({ emailBlockedBy: null })
      expect((await send(januaryInvoice, ['clara@example.test'])).outcome).toBe('accepted')
    })

    it('keep a Draft from having a Delivery', async () => {
      // The Transactions of November are free again since the cancellation.
      const { rows: customers } = await sql(
        `SELECT id FROM customers WHERE name = 'Erika Mustermann'`,
      )
      const draft = await api.mutate<{ id: string }>('invoices.createDraft', {
        customerId: customers[0].id,
        period: { from: '2026-11-01', to: '2026-11-30' },
      })
      const ref: Ref = { kind: 'invoice', id: draft.id }

      expect(await refusalOf(send(ref, ['kundin@example.test']))).toBe('notAnIssuedInvoice')
      expect(await refusalOf(of(ref))).toBe('notAnIssuedInvoice')
      expect((await file(ref, true)).statusCode).toBe(404)
      const { rows: users } = await sql('SELECT id FROM users')
      await expect(
        sql(
          `INSERT INTO deliveries (invoice_id, channel, attempted_at, attempted_by)
           VALUES ($1, 'download', now(), $2)`,
          [draft.id, users[0].id],
        ),
      ).rejects.toThrow('only an issued document has a Delivery')
    })
  })

  describe('the database', () => {
    it('keeps a Delivery from being changed', async () => {
      await expect(sql(`UPDATE deliveries SET outcome = 'accepted'`)).rejects.toThrow(
        'a Delivery cannot be changed',
      )
      await expect(sql(`UPDATE deliveries SET attempted_at = now()`)).rejects.toThrow(
        'a Delivery cannot be changed',
      )
    })

    it('keeps a Delivery from being removed', async () => {
      const { rows } = await sql('SELECT count(*)::int AS count FROM deliveries')
      expect(rows[0].count).toBeGreaterThan(0)

      await expect(sql('DELETE FROM deliveries')).rejects.toThrow('a Delivery cannot be deleted')

      expect((await sql('SELECT count(*)::int AS count FROM deliveries')).rows).toEqual(rows)
    })

    it('takes only a complete emailed Delivery, and a download Delivery without the fields of an email', async () => {
      const { rows: users } = await sql('SELECT id FROM users')
      const insert = (columns: string, values: string) =>
        sql(
          `INSERT INTO deliveries (invoice_id, attempted_at, attempted_by, ${columns})
           VALUES ($1, now(), $2, ${values})`,
          [januaryInvoice.id, users[0].id],
        )

      await expect(insert('channel', `'email'`)).rejects.toThrow('deliveries_channel_check')
      await expect(
        insert(
          'channel, recipients, outcome, server_response, message_id',
          `'email', '[]', 'accepted', '250 Ok', '<a@example.test>'`,
        ),
      ).rejects.toThrow('deliveries_channel_check')
      await expect(insert('channel, outcome', `'download', 'accepted'`)).rejects.toThrow(
        'deliveries_channel_check',
      )
    })
  })
})

describe('an instance without SMTP settings', () => {
  let t: TestApp
  let api: Api

  beforeAll(async () => {
    t = await startTestApp()
    t.provider.signInAs(erika)
    const browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)
  })
  afterAll(() => t.stop())

  it('is download-only: it says so, and sends nothing', async () => {
    expect(await api.query('deliveries.email')).toBeNull()
    expect(
      await refusalOf(
        api.mutate('deliveries.send', {
          kind: 'invoice',
          id: '00000000-0000-4000-8000-000000000000',
          recipients: ['kundin@example.test'],
        }),
      ),
    ).toBe('emailNotConfigured')
    expect(await refusalOf(api.mutate('deliveries.sendAll', { documents: [] }))).toBe(
      'emailNotConfigured',
    )
    expect(await refusalOf(api.mutate('deliveries.sendTestEmail', { language: 'de' }))).toBe(
      'emailNotConfigured',
    )
  })

  it('still keeps the email settings, without a generated signature to show', async () => {
    await api.mutate('deliveries.saveSettings', {
      replyTo: 'service@example.test',
      bcc: '',
      signatures: { de: 'Ihr Ladepark-Team', en: '' },
    })

    expect(await api.query('deliveries.settings')).toEqual({
      replyTo: 'service@example.test',
      bcc: '',
      signatures: { de: 'Ihr Ladepark-Team', en: '' },
      generatedSignatures: null,
    })
  })
})
