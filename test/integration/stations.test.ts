import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { dayOf } from '../../src/server/billing/rules.ts'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, ApiRefusal, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp, timeZone } from '../support/app.ts'
import type { Browser } from '../support/browser.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { operatorMasterData } from '../support/operator.ts'
import { textOf } from '../support/pdf.ts'

const claims = { [accessClaim.name]: [accessClaim.value] }
const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims,
}
const max = { subject: 'user-max', name: 'Max Beispiel', email: 'max@example.test', claims }

const dayMs = 24 * 60 * 60 * 1000

/**
 * The recorded CitrineOS with three finished OCPP 1.6 Transactions of one
 * Authorization, one per day from the day of the recorded one on. The one of
 * the second day is of a second Station, SIM-17, which has no meter serial
 * number.
 */
function testCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Record<
    string,
    unknown
  > & { startTime: string; endTime: string }
  const later = (time: string, days: number) =>
    new Date(new Date(time).getTime() + days * dayMs).toISOString()
  tables.ChargingStations.push({
    ...tables.ChargingStations.find((station) => station.ocppConnectionName === 'SIM-16'),
    id: 77,
    ocppConnectionName: 'SIM-17',
    meterSerialNumber: null,
  })
  for (const days of [1, 2]) {
    tables.Transactions.push({
      ...recorded,
      ...(days === 1 ? { stationId: 77 } : {}),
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
    tables,
    reader: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
    /** The start day of the Transaction `days` after the recorded one. */
    day: (days: number) => dayOf(new Date(later(recorded.startTime, days)), timeZone),
  }
}

type Station = {
  id: string
  name: string
  protocol: string | null
  meterSerialNumber: string | null
  meteringStatement: string
  meteringStatementChangedBy: string | null
  meteringStatementChangedAt: string | null
}
type Invoice = {
  state: 'draft' | 'issued'
  lines: { amountCents: number | null }[]
  totals: { grossCents: number }
  issueBlockedBy: string[]
}

const disclosure = {
  notStated: (station: string) =>
    `Die Energiemengen ergeben sich aus der Differenz zwischen End- und Anfangszählerstand des Zählers der Ladestation ${station}. Die Zählerstände wurden von der Ladestation elektronisch übermittelt und ohne manuelle Eingabe übernommen.`,
  conformityAssessedMeter: (station: string) =>
    `Die Energiemengen ergeben sich aus der Differenz zwischen End- und Anfangszählerstand des konformitätsbewerteten Zählers (MID) der Ladestation ${station}. Die Zählerstände wurden von der Ladestation elektronisch übermittelt und ohne manuelle Eingabe übernommen. Signierte Messdatensätze liegen nicht vor.`,
}

describe('Stations and their Metering Statements', () => {
  const citrineos = testCitrineos()
  let t: TestApp
  let browser: Browser
  let api: Api
  let customerId: string

  const stations = () => api.query<Station[]>('stations.list')
  const station = async (name: string) => {
    const found = (await stations()).find((candidate) => candidate.name === name)
    if (!found) throw new Error(`no Station ${name}`)
    return found
  }
  const state = (name: string, meteringStatement: string) =>
    station(name).then(({ id }) =>
      api.mutate('stations.setMeteringStatement', { id, meteringStatement }),
    )
  const draftOfDays = async (from: number, to = from) =>
    (
      await api.mutate<{ id: string }>('invoices.createDraft', {
        customerId,
        period: { from: citrineos.day(from), to: citrineos.day(to) },
      })
    ).id
  const invoice = (id: string) => api.query<Invoice>('invoices.get', { id })
  const pdf = async (id: string, file: 'invoice' | 'preview') =>
    (
      await t.app.inject({
        method: 'GET',
        url: `/files/invoices/${id}/${file}.pdf`,
        cookies: browser.cookies(),
      })
    ).rawPayload
  const frozenStations = async (id: string) =>
    (await t.database.pool.query(`SELECT stations FROM invoices WHERE id = $1`, [id])).rows[0]
      .stations

  beforeAll(async () => {
    // The clock of the test stands at 1 March 2027, 08:00 UTC.
    t = await startTestApp({ citrineos: citrineos.reader })
    t.provider.signInAs(erika)
    browser = t.openBrowser()
    await browser.get('/auth/login')
    api = apiOf(t.app, browser)

    await api.mutate('sync.run')
    await api.mutate('operator.save', operatorMasterData())
    customerId = (
      await api.mutate<{ id: string }>('customers.create', {
        kind: 'private',
        name: 'Erika Mustermann',
        street: 'Heidestraße 17',
        postalCode: '51147',
        city: 'Köln',
        country: 'DE',
      })
    ).id
    const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
    const card = authorizations.find((authorization) => authorization.label === 'Testkarte Blau')
    await api.mutate('assignments.create', { customerId, authorizationId: card?.id })
    await api.mutate('priceVersions.create', { validFrom: citrineos.day(0), energyPrice: '0.5' })
  })
  afterAll(() => t.stop())

  describe('the list of Stations', () => {
    it('holds the Stations CitrineOS knows, by name, with protocol and meter serial number', async () => {
      expect(
        (await stations()).map(({ name, protocol, meterSerialNumber }) => ({
          name,
          protocol,
          meterSerialNumber,
        })),
      ).toEqual([
        { name: 'SIM-16', protocol: 'ocpp1.6', meterSerialNumber: 'SIM-METER-16-0001' },
        { name: 'SIM-17', protocol: 'ocpp1.6', meterSerialNumber: null },
        { name: 'SIM-201', protocol: 'ocpp2.0.1', meterSerialNumber: null },
      ])
    })

    it('starts every newly synced Station as "not stated", changed by no one', async () => {
      for (const synced of await stations()) {
        expect(synced).toMatchObject({
          meteringStatement: 'notStated',
          meteringStatementChangedBy: null,
          meteringStatementChangedAt: null,
        })
      }
    })
  })

  describe('changing a Metering Statement', () => {
    it('records the User and the time', async () => {
      await state('SIM-16', 'conformityAssessedMeter')

      expect(await station('SIM-16')).toMatchObject({
        meteringStatement: 'conformityAssessedMeter',
        meteringStatementChangedBy: 'Erika Mustermann',
        meteringStatementChangedAt: '2027-03-01T08:00:00.000Z',
      })
      // The other Stations are as they were.
      expect(await station('SIM-17')).toMatchObject({
        meteringStatement: 'notStated',
        meteringStatementChangedBy: null,
      })
    })

    it('names the User of the latest change, and its time', async () => {
      t.advanceClock(90 * 60 * 1000)
      t.provider.signInAs(max)
      const other = t.openBrowser()
      await other.get('/auth/login')
      const { id } = await station('SIM-16')
      await apiOf(t.app, other).mutate('stations.setMeteringStatement', {
        id,
        meteringStatement: 'signedRecords',
      })

      expect(await station('SIM-16')).toMatchObject({
        meteringStatement: 'signedRecords',
        meteringStatementChangedBy: 'Max Beispiel',
        meteringStatementChangedAt: '2027-03-01T09:30:00.000Z',
      })
    })

    it('can go back to "not stated", which is a change like any other', async () => {
      t.advanceClock(60 * 1000)
      await state('SIM-16', 'notStated')

      expect(await station('SIM-16')).toMatchObject({
        meteringStatement: 'notStated',
        meteringStatementChangedBy: 'Erika Mustermann',
        meteringStatementChangedAt: '2027-03-01T09:31:00.000Z',
      })
    })

    it('records nothing when the statement stays what it is', async () => {
      t.advanceClock(60 * 1000)
      await state('SIM-16', 'notStated')

      expect(await station('SIM-16')).toMatchObject({
        meteringStatementChangedAt: '2027-03-01T09:31:00.000Z',
      })
    })

    it('accepts no statement but the three', async () => {
      const { id } = await station('SIM-16')

      await expect(
        api.mutate('stations.setMeteringStatement', { id, meteringStatement: 'calibrated' }),
      ).rejects.toBeInstanceOf(ApiRefusal)
    })

    it('refuses a Station that does not exist', async () => {
      await expect(
        api.mutate('stations.setMeteringStatement', {
          id: '00000000-0000-4000-8000-000000000000',
          meteringStatement: 'signedRecords',
        }),
      ).rejects.toMatchObject({ message: 'notFound' })
    })

    it('survives a sync, which follows CitrineOS in everything else', async () => {
      await state('SIM-17', 'conformityAssessedMeter')
      const row = citrineos.tables.ChargingStations.find(
        (candidate) => candidate.ocppConnectionName === 'SIM-201',
      )
      Object.assign(row ?? {}, { meterSerialNumber: 'SIM-METER-201-0001' })
      await api.mutate('sync.run')

      expect(await station('SIM-17')).toMatchObject({
        meteringStatement: 'conformityAssessedMeter',
      })
      expect(await station('SIM-201')).toMatchObject({
        meterSerialNumber: 'SIM-METER-201-0001',
        meteringStatement: 'notStated',
      })
    })
  })

  describe('an Invoice with lines of two Stations', () => {
    let id: string

    it('has the same lines and amounts whatever the Metering Statements say', async () => {
      // SIM-16 is "not stated", SIM-17 "conformity-assessed meter".
      id = await draftOfDays(0, 1)
      const before = await invoice(id)
      expect(before.lines).toHaveLength(2)
      expect(before.issueBlockedBy).toEqual([])

      await state('SIM-16', 'signedRecords')
      await state('SIM-17', 'notStated')
      expect(await invoice(id)).toEqual(before)

      await state('SIM-16', 'notStated')
      await state('SIM-17', 'conformityAssessedMeter')
      expect(await invoice(id)).toEqual(before)
    })

    it('shows on the preview the disclosure text of each Station as its statement is now', async () => {
      const text = await textOf(await pdf(id, 'preview'))

      expect(text).toContain(disclosure.notStated('SIM-16 (Zählernummer SIM-METER-16-0001)'))
      expect(text).toContain(disclosure.conformityAssessedMeter('SIM-17'))
    })

    it('freezes the Metering Statement and the meter serial number of each Station at Issue', async () => {
      await api.mutate('invoices.issue', { id })

      expect(await frozenStations(id)).toMatchObject([
        { name: 'SIM-16', meterSerialNumber: 'SIM-METER-16-0001', meteringStatement: 'notStated' },
        { name: 'SIM-17', meterSerialNumber: null, meteringStatement: 'conformityAssessedMeter' },
      ])
    })

    it('prints, once per Station, the meter serial number beside the name and the disclosure text', async () => {
      const text = await textOf(await pdf(id, 'invoice'))

      expect(text).toContain('SIM-16, Zählernummer SIM-METER-16-0001: Musterhof')
      expect(text).toContain(disclosure.notStated('SIM-16 (Zählernummer SIM-METER-16-0001)'))
      // The name alone, and no bracket: CitrineOS has no meter serial number for SIM-17.
      expect(text).toContain('SIM-17: Musterhof')
      expect(text).toContain(disclosure.conformityAssessedMeter('SIM-17'))
      expect(text.split('Die Energiemengen ergeben sich').length - 1).toBe(2)
    })

    it('keeps what it froze when the Metering Statement or the meter serial number changes afterwards', async () => {
      const original = await pdf(id, 'invoice')
      await state('SIM-16', 'signedRecords')
      const row = citrineos.tables.ChargingStations.find(
        (candidate) => candidate.ocppConnectionName === 'SIM-17',
      )
      Object.assign(row ?? {}, { meterSerialNumber: 'SIM-METER-17-0001' })
      await api.mutate('sync.run')

      expect(await frozenStations(id)).toMatchObject([
        { name: 'SIM-16', meterSerialNumber: 'SIM-METER-16-0001', meteringStatement: 'notStated' },
        { name: 'SIM-17', meterSerialNumber: null, meteringStatement: 'conformityAssessedMeter' },
      ])
      expect((await pdf(id, 'invoice')).equals(original)).toBe(true)
    })

    it('prints on the next Invoice what holds then', async () => {
      const next = await draftOfDays(2)
      await api.mutate('invoices.issue', { id: next })

      expect(await frozenStations(next)).toMatchObject([
        { name: 'SIM-16', meteringStatement: 'signedRecords' },
      ])
      expect(await textOf(await pdf(next, 'invoice'))).toContain(
        'Signierte Messdatensätze der Ladestation stellt der Betreiber auf Anfrage bereit.',
      )
    })
  })
})
