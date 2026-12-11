import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { smtpMailer } from '../../src/server/delivery/mailer.ts'
import { type Api, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp } from '../support/app.ts'
import type { Browser } from '../support/browser.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { type FakeSmtpServer, startFakeSmtpServer } from '../support/fake-smtp.ts'
import { operatorMasterData } from '../support/operator.ts'
import { entriesOf } from '../support/zip.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

type Row = Record<string, unknown>

/**
 * The recorded CitrineOS with its OCPP 1.6 Transaction moved to 11 December
 * 2026 (7.250 kWh) and one more of the same Authorization on 20 December 2026
 * (20 kWh).
 */
function winterCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Row
  recorded.startTime = '2026-12-11T03:13:16.000Z'
  recorded.endTime = '2026-12-11T04:43:16.000Z'
  tables.Transactions.splice(0, tables.Transactions.length, recorded, {
    ...recorded,
    id: 70,
    transactionId: '70',
    startTime: '2026-12-20T10:00:00.000Z',
    endTime: '2026-12-20T12:00:00.000Z',
    totalKwh: 20,
    StartTransaction: { meterStart: 1_507_250 },
    StopTransaction: { meterStop: 1_527_250, idTokenValue: null },
  })
  return citrineosAdapter(fakeHasura('2.1.0', tables).transport)
}

type Named = { id: string | null; number: string; issuedOn: string }
type Exported = {
  invoices: { number: string | null; cancelsNumber: string | null }[]
  chargingReceipts: { number: string | null; replacesNumber: string | null }[]
}

/**
 * A document whose predecessor a Purge has taken (spec section 12.4): the
 * Cancellation Invoice of a purged Invoice, and the replacement of a purged
 * withdrawn Charging Receipt. The stub keeps number and date of the
 * predecessor, and every place that names it still does.
 */
describe('a document that names a purged one', () => {
  let smtp: FakeSmtpServer
  let t: TestApp
  let clock = new Date('2027-03-01T08:00:00Z')
  let browser: Browser
  let api: Api
  let carla: string
  let assignmentId: string
  let anna: string
  /** Carla's Charging Receipt LB-2027-0001, withdrawn in 2028. */
  let withdrawn: string
  /** Its replacement LB-2028-0001. */
  let replacement: string
  /** Anna's Invoice RE-2027-0001, cancelled in 2028. */
  let invoice: string
  /** Its Cancellation Invoice RE-2028-0001. */
  let cancellation: string

  /** Moves the clock to a moment years later; Erika logs in again, her session has run out. */
  const goTo = async (moment: string) => {
    const next = new Date(moment)
    t.advanceClock(next.getTime() - clock.getTime())
    clock = next
    t.provider.signInAs(erika)
    await browser.get('/auth/login')
  }
  const purge = (documents: string[]) =>
    api.mutate('retention.purge', { documents, transactions: [], assignments: [], exemptions: [] })
  const exportOf = async (customerId: string): Promise<Exported> => {
    const response = await t.app.inject({
      method: 'GET',
      url: `/files/customers/${customerId}/customer-data.zip`,
      cookies: browser.cookies(),
    })
    expect(response.statusCode).toBe(200)
    const json = entriesOf(response.rawPayload).get('customer-data.json') as Buffer
    return JSON.parse(json.toString('utf8'))
  }

  beforeAll(async () => {
    smtp = await startFakeSmtpServer()
    t = await startTestApp({
      citrineos: winterCitrineos(),
      startAt: clock,
      mailer: smtpMailer(
        {
          host: smtp.host,
          port: smtp.port,
          user: undefined,
          password: undefined,
          from: 'billing@example.test',
        },
        500,
      ),
    })
    t.provider.signInAs(erika)
    browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)
    await api.mutate('sync.run')
    await api.mutate('operator.save', operatorMasterData())
    await api.mutate('priceVersions.create', { validFrom: '2026-01-01', energyPrice: '0.5' })
    const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
    const cardId = authorizations.find((each) => each.label === 'Testkarte Blau')?.id as string
    const address = { street: 'Heidestraße 17', postalCode: '51147', city: 'Köln', country: 'DE' }

    // The card is Carla's, receipt-only, until 15 December 2026, and Anna's from the day after.
    ;({ id: carla } = await api.mutate<{ id: string }>('customers.create', {
      kind: 'private',
      name: 'Carla Beleg',
      ...address,
      defaultBillingMode: 'receiptOnly',
    }))
    ;({ id: assignmentId } = await api.mutate<{ id: string }>('assignments.create', {
      customerId: carla,
      authorizationId: cardId,
      validFrom: '2026-11-01',
      validTo: '2026-12-15',
      costBasis: { method: 'householdSupplierPrice', householdPrice: '0.3000' },
      vehicleReference: 'K-CB 1234 E',
    }))
    ;({ id: anna } = await api.mutate<{ id: string }>('customers.create', {
      kind: 'private',
      name: 'Anna Beispiel',
      email: 'anna@example.test',
      ...address,
    }))
    await api.mutate('assignments.create', {
      customerId: anna,
      authorizationId: cardId,
      validFrom: '2026-12-16',
    })
    const december = { from: '2026-12-01', to: '2026-12-31' }
    const receiptDraft = async () =>
      (
        await api.mutate<{ ids: string[] }>('chargingReceipts.createDrafts', {
          assignmentId,
          period: december,
        })
      ).ids[0] as string

    // 2027: both are issued.
    withdrawn = await receiptDraft()
    await api.mutate('chargingReceipts.issue', { id: withdrawn })
    ;({ id: invoice } = await api.mutate<{ id: string }>('invoices.createDraft', {
      customerId: anna,
      period: december,
    }))
    await api.mutate('invoices.issue', { id: invoice })

    // 2028: the Charging Receipt is withdrawn and replaced, the Invoice cancelled.
    await goTo('2028-02-01T08:00:00Z')
    await api.mutate('chargingReceipts.withdraw', { id: withdrawn, reason: 'Falscher Preis' })
    replacement = await receiptDraft()
    await api.mutate('chargingReceipts.issue', { id: replacement })
    ;({ id: cancellation } = await api.mutate<{ id: string }>('invoices.cancel', {
      id: invoice,
      reason: 'Falscher Preis',
    }))
  })

  afterAll(async () => {
    await t.stop()
    await smtp.stop()
  })

  describe('the replacement of a purged Charging Receipt', () => {
    beforeAll(async () => {
      // The Retention Period of the withdrawn one, issued 2027, has ended; that of its replacement has not.
      await goTo('2034-01-02T08:00:00Z')
      await purge([withdrawn])
    })

    it('still names it by number and date, without a document to open', async () => {
      const { replaces } = await api.query<{ replaces: Named }>('chargingReceipts.get', {
        id: replacement,
      })

      expect(replaces).toEqual({ id: null, number: 'LB-2027-0001', issuedOn: '2027-03-01' })
    })

    it('still names it in the data export of its Customer', async () => {
      expect((await exportOf(carla)).chargingReceipts).toMatchObject([
        { number: 'LB-2028-0001', replacesNumber: 'LB-2027-0001' },
      ])
    })
  })

  describe('the data export of a Customer', () => {
    it('holds issued Charging Receipts only: a Draft is not in it', async () => {
      await api.mutate('chargingReceipts.withdraw', { id: replacement, reason: 'Nochmals' })
      const { ids } = await api.mutate<{ ids: string[] }>('chargingReceipts.createDrafts', {
        assignmentId,
        period: { from: '2026-12-01', to: '2026-12-31' },
      })

      const { chargingReceipts } = await exportOf(carla)
      expect(chargingReceipts.map((each) => each.number)).toEqual(['LB-2028-0001'])

      await api.mutate('chargingReceipts.deleteDraft', { id: ids[0] })
    })
  })

  describe('the Cancellation Invoice of a purged Invoice', () => {
    beforeAll(async () => {
      await goTo('2036-01-02T08:00:00Z')
      await purge([invoice])
    })

    it('still names it by number and date, without a document to open', async () => {
      const { cancels } = await api.query<{ cancels: Named }>('invoices.get', { id: cancellation })

      expect(cancels).toEqual({ id: null, number: 'RE-2027-0001', issuedOn: '2027-03-01' })
    })

    it('still names it in the data export of its Customer', async () => {
      expect((await exportOf(anna)).invoices).toMatchObject([
        { number: 'RE-2028-0001', cancelsNumber: 'RE-2027-0001' },
      ])
    })

    it('still names it in the email that delivers it', async () => {
      await api.mutate('deliveries.send', {
        kind: 'invoice',
        id: cancellation,
        recipients: ['anna@example.test'],
      })

      expect(smtp.received.at(-1)?.bodies[0]?.text).toContain(
        'Sie storniert die Rechnung RE-2027-0001 vom 01.03.2027.',
      )
    })
  })
})
