import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { type Api, ApiRefusal, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp } from '../support/app.ts'
import type { Browser } from '../support/browser.ts'
import { fakeHasura, recordedTables } from '../support/fake-hasura.ts'
import { operatorMasterData } from '../support/operator.ts'
import { textOf } from '../support/pdf.ts'

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}

type Row = Record<string, unknown>

/**
 * An altered copy of the fixtures (the check for UA-3): the recorded
 * CitrineOS with its OCPP 1.6 Transaction moved to 11 December 2026 (7.250
 * kWh) and one more of the same Authorization on 20 December 2026 (20 kWh),
 * whose row the tests change as CitrineOS might after the Transaction ended.
 */
function winterCitrineos() {
  const tables = recordedTables('2.1.0')
  const recorded = tables.Transactions.find((row) => row.transactionId === '1') as Row
  recorded.startTime = '2026-12-11T03:13:16.000Z'
  recorded.endTime = '2026-12-11T04:43:16.000Z'
  const december: Row = {
    ...recorded,
    id: 70,
    transactionId: '70',
    startTime: '2026-12-20T10:00:00.000Z',
    endTime: '2026-12-20T12:00:00.000Z',
    totalKwh: 20,
    StartTransaction: { meterStart: 1_507_250 },
    StopTransaction: { meterStop: 1_527_250, idTokenValue: null },
  }
  tables.Transactions.push(december)
  return {
    reader: citrineosAdapter(fakeHasura('2.1.0', tables).transport),
    tables,
    december,
    /** CitrineOS holds another end reading and total for the Transaction of 20 December. */
    correct(kwh: number) {
      december.totalKwh = kwh
      december.StopTransaction = { meterStop: 1_507_250 + kwh * 1000, idTokenValue: null }
    },
  }
}

type Discrepancy = {
  id: string
  cause: string
  field: string
  position: number | null
  oldValue: unknown
  newValue: unknown
  raisedAt: string
  acknowledgement: { by: string; at: string; note: string } | null
}
type Document = { state: string; pdfSha256: string | null; discrepancies: Discrepancy[] }
type Listed = { id: string; openDiscrepancies: number }
type Copy = {
  citrineosTransactionId: string
  meterStopWh: number
  citrineosTotalKwh: number
  condition: string
}

const december = { from: '2026-12-01', to: '2026-12-31' }
const hour = 60 * 60 * 1000

async function refusalOf(call: Promise<unknown>) {
  const error = await call.then(
    () => undefined,
    (thrown: unknown) => thrown,
  )
  if (!(error instanceof ApiRefusal)) throw new Error('the API did not refuse')
  return error.message
}

/** The app on 20 January 2027 with the winter CitrineOS synced and the Operator set up. */
async function start(citrineos: ReturnType<typeof winterCitrineos>) {
  const t = await startTestApp({
    citrineos: citrineos.reader,
    startAt: new Date('2027-01-20T08:00:00Z'),
  })
  t.provider.signInAs(erika)
  const browser = t.openBrowser()
  await browser.get('/auth/login')
  const api = apiOf(t.app, browser)
  await api.mutate('sync.run')
  await api.mutate('operator.save', operatorMasterData())
  const authorizations = await api.query<{ id: string; label: string }[]>('authorizations.list')
  const cardId = authorizations.find((each) => each.label === 'Testkarte Blau')?.id as string
  return { t, browser, api, cardId }
}

describe('a Discrepancy on an issued Invoice', () => {
  const citrineos = winterCitrineos()
  let t: TestApp
  let browser: Browser
  let api: Api
  let cardId: string
  let customerId: string
  let assignmentId: string
  let invoiceId: string
  let original: Buffer
  let frozen: string

  const sql = (text: string, values: unknown[] = []) => t.database.pool.query(text, values)
  const invoice = (id = invoiceId) => api.query<Document>('invoices.get', { id })
  const discrepancies = async () => (await invoice()).discrepancies
  const badge = async (id = invoiceId) =>
    (await api.query<Listed[]>('invoices.list')).find((each) => each.id === id)?.openDiscrepancies
  const sync = () => api.mutate('sync.run')
  const copy = async () =>
    (await api.query<Copy[]>('transactions.list')).find(
      (each) => each.citrineosTransactionId === '70',
    )
  const pdf = async () =>
    (
      await t.app.inject({
        method: 'GET',
        url: `/files/invoices/${invoiceId}/invoice.pdf`,
        cookies: browser.cookies(),
      })
    ).rawPayload
  /** The stored Invoice and its lines as text, without what a cancellation adds. */
  const stored = async () => {
    const { rows } = await sql(
      `SELECT (to_jsonb(i) - 'pdf')::text || md5(i.pdf) ||
         (SELECT jsonb_agg(to_jsonb(l) ORDER BY l.position)::text
            FROM invoice_lines l WHERE l.invoice_id = i.id) AS document
       FROM invoices i WHERE i.id = $1`,
      [invoiceId],
    )
    return rows[0].document as string
  }
  const acknowledge = (id: string, note?: string) =>
    api.mutate('discrepancies.acknowledge', { id, note })

  beforeAll(async () => {
    ;({ t, browser, api, cardId } = await start(citrineos))
    ;({ id: customerId } = await api.mutate<{ id: string }>('customers.create', {
      kind: 'private',
      name: 'Erika Mustermann',
      street: 'Heidestraße 17',
      postalCode: '51147',
      city: 'Köln',
      country: 'DE',
    }))
    ;({ id: assignmentId } = await api.mutate<{ id: string }>('assignments.create', {
      customerId,
      authorizationId: cardId,
      validFrom: '2026-11-01',
    }))
    await api.mutate('priceVersions.create', { validFrom: '2026-11-01', energyPrice: '0.5' })
    ;({ id: invoiceId } = await api.mutate<{ id: string }>('invoices.createDraft', {
      customerId,
      period: december,
    }))
    await api.mutate('invoices.issue', { id: invoiceId })
    original = await pdf()
    frozen = await stored()
  })

  afterAll(() => t.stop())

  it('has none while CitrineOS holds what the Invoice was made from', async () => {
    await sync()

    expect(await discrepancies()).toEqual([])
    expect(await badge()).toBe(0)
  })

  it('is not raised by a change to a Price Version, a Tariff, Customer master data or a Label', async () => {
    await api.mutate('priceVersions.create', { validFrom: '2026-12-01', energyPrice: '0.9' })
    const { id: tariffId } = await api.mutate<{ id: string }>('tariffs.create', {
      name: 'Teurer',
      priceKind: 'gross',
    })
    await api.mutate('assignments.setTariff', { id: assignmentId, tariffId })
    await api.mutate('assignments.setTariff', { id: assignmentId, tariffId: null })
    await api.mutate('customers.update', {
      id: customerId,
      kind: 'private',
      name: 'Erika Musterfrau',
      street: 'Neue Straße 1',
      postalCode: '50667',
      city: 'Köln',
      country: 'DE',
    })
    await api.mutate('authorizations.setLabel', { id: cardId, label: 'Karte Rot' })
    await sync()

    expect(await discrepancies()).toEqual([])
    expect(await badge()).toBe(0)
  })

  it('is not raised by any change to the Station or its Location, nor by their deletion', async () => {
    const before = await invoice()
    const pdfBefore = await pdf()
    const { tables } = citrineos
    const held = structuredClone({
      stations: tables.ChargingStations,
      locations: tables.Locations,
      transactions: tables.Transactions,
    })
    for (const station of tables.ChargingStations) {
      Object.assign(station, {
        ocppConnectionName: `NEU-${station.id}`,
        protocol: 'ocpp2.0.1',
      })
    }
    for (const evse of tables.Evses) evse.evseId = 'DE*821*E4050*1'
    for (const location of tables.Locations) {
      Object.assign(location, {
        name: 'Neuer Hof',
        address: 'Neue Straße 2',
        postalCode: '99999',
        city: 'Neustadt',
        country: 'AT',
      })
    }
    await sync()
    expect(await invoice()).toEqual(before)

    // CitrineOS blanks the Station of a Transaction when the Station is deleted.
    tables.ChargingStations = []
    tables.Locations = []
    for (const row of tables.Transactions) Object.assign(row, { stationId: null, locationId: null })
    await sync()
    expect(await invoice()).toEqual(before)
    expect((await pdf()).equals(pdfBefore)).toBe(true)

    tables.ChargingStations = held.stations
    tables.Locations = held.locations
    for (const [index, row] of tables.Transactions.entries()) {
      const { stationId, locationId } = held.transactions[index] ?? {}
      Object.assign(row, { stationId, locationId })
    }
    await sync()
  })

  describe('when a sync finds a copied field of a Transaction on it changed (UA-3)', () => {
    let reading: Discrepancy

    it('is raised with the old and the new value, per field', async () => {
      t.advanceClock(hour)
      citrineos.correct(21)

      await sync()

      const found = await discrepancies()
      expect(found).toHaveLength(2)
      expect(found).toContainEqual(
        expect.objectContaining({
          cause: 'sync',
          field: 'meterStopWh',
          position: 2,
          oldValue: 1_527_250,
          newValue: 1_528_250,
          raisedAt: '2027-01-20T09:00:00.000Z',
          acknowledgement: null,
        }),
      )
      expect(found).toContainEqual(
        expect.objectContaining({
          cause: 'sync',
          field: 'citrineosTotalKwh',
          position: 2,
          oldValue: 20,
          newValue: 21,
        }),
      )
      reading = found.find((each) => each.field === 'meterStopWh') as Discrepancy
    })

    it('shows as a badge where the Invoice is listed', async () => {
      expect(await badge()).toBe(2)
      const ofCustomer = await api.query<Listed[]>('invoices.list', { customerId })
      expect(ofCustomer.find((each) => each.id === invoiceId)?.openDiscrepancies).toBe(2)
    })

    it('never changes the document: the Invoice, its lines and its PDF stay byte-identical', async () => {
      expect(await stored()).toBe(frozen)
      expect((await pdf()).equals(original)).toBe(true)
      expect(await textOf(await pdf())).not.toContain('Abweichung')
    })

    it('leaves the copy of the Transaction as the Invoice has it', async () => {
      expect(await copy()).toMatchObject({
        meterStopWh: 1_527_250,
        citrineosTotalKwh: 20,
        condition: 'onIssuedDocument',
      })
    })

    it('is not raised again by the next sync that finds the same', async () => {
      t.advanceClock(hour)
      await sync()

      const found = await discrepancies()
      expect(found).toHaveLength(2)
      expect(found.map((each) => each.raisedAt)).toEqual([
        '2027-01-20T09:00:00.000Z',
        '2027-01-20T09:00:00.000Z',
      ])
    })

    it('is acknowledged with an optional note, which records the User and the time', async () => {
      await acknowledge(reading.id, 'Mit dem Kunden geklärt')

      const found = await discrepancies()
      expect(found).toHaveLength(2)
      expect(found.find((each) => each.id === reading.id)?.acknowledgement).toEqual({
        by: 'Erika Mustermann',
        at: '2027-01-20T10:00:00.000Z',
        note: 'Mit dem Kunden geklärt',
      })
    })

    it('stays on the detail page as acknowledged and no longer counts on the badge', async () => {
      expect(await badge()).toBe(1)
      const total = (await discrepancies()).find((each) => each.field === 'citrineosTotalKwh')
      await acknowledge(total?.id as string)

      expect(await badge()).toBe(0)
      expect((await discrepancies()).map((each) => each.acknowledgement?.note)).toEqual(
        expect.arrayContaining(['Mit dem Kunden geklärt', '']),
      )
    })

    it('cannot be acknowledged twice, and an unknown one not at all', async () => {
      expect(await refusalOf(acknowledge(reading.id))).toBe('discrepancyNotOpen')
      expect(await refusalOf(acknowledge('7b7a4f0e-3f43-4b0c-9a39-6d1f6f0b9e11'))).toBe('notFound')
    })

    it('stays acknowledged while the next sync finds the same', async () => {
      await sync()

      expect(await badge()).toBe(0)
      expect(await discrepancies()).toHaveLength(2)
    })

    it('is raised anew by a later, different change, beside the acknowledged one', async () => {
      t.advanceClock(hour)
      citrineos.correct(22)

      await sync()

      const found = (await discrepancies()).filter((each) => each.field === 'meterStopWh')
      expect(found).toHaveLength(2)
      expect(found.find((each) => each.acknowledgement)?.newValue).toBe(1_528_250)
      expect(found.find((each) => !each.acknowledgement)).toMatchObject({
        oldValue: 1_527_250,
        newValue: 1_529_250,
        raisedAt: '2027-01-20T11:00:00.000Z',
      })
      expect(await badge()).toBe(2)
    })

    it('disappears by itself when CitrineOS returns to what the Invoice says', async () => {
      citrineos.correct(20)

      await sync()

      expect(await discrepancies()).toEqual([])
      expect(await badge()).toBe(0)
      expect(await stored()).toBe(frozen)
    })
  })

  describe('when an Assignment or Exemption change takes a Transaction away from its Customer', () => {
    it('is raised with where the Transaction belonged and where it belongs now', async () => {
      // The API keeps an Assignment covering what is issued; whatever ends it earlier is found.
      await sql(`UPDATE assignments SET valid_to = '2026-12-15' WHERE id = $1`, [assignmentId])

      await sync()

      expect(await discrepancies()).toEqual([
        expect.objectContaining({
          cause: 'assignment',
          field: 'belonging',
          position: 2,
          oldValue: {
            kind: 'assigned',
            customerId,
            customerName: 'Erika Musterfrau',
            customerNumber: 10001,
            billingMode: 'invoiced',
          },
          newValue: { kind: 'unassigned' },
          acknowledgement: null,
        }),
      ])
      expect(await badge()).toBe(1)
    })

    it('follows an Exemption that covers the start day of the Transaction', async () => {
      const { id } = await api.mutate<{ id: string }>('exemptions.create', {
        authorizationId: cardId,
        validFrom: '2026-12-16',
        validTo: '2026-12-31',
      })

      const found = await discrepancies()
      expect(found).toHaveLength(1)
      expect(found[0]?.newValue).toEqual({ kind: 'exempt' })

      await api.mutate('exemptions.delete', { id })
      expect((await discrepancies())[0]?.newValue).toEqual({ kind: 'unassigned' })
    })

    it('leaves the Invoice and its PDF byte-identical, and the Transaction on it', async () => {
      expect(await stored()).toBe(frozen)
      expect((await pdf()).equals(original)).toBe(true)
      expect((await copy())?.condition).toBe('onIssuedDocument')
    })

    it('disappears by itself when the Assignment covers the Transaction again', async () => {
      await api.mutate('assignments.update', { id: assignmentId, validFrom: '2026-11-01' })

      expect(await discrepancies()).toEqual([])
      expect(await badge()).toBe(0)
    })
  })

  describe('when the Invoice is cancelled', () => {
    let cancellationId: string

    it('blocks nothing: an Invoice with an open Discrepancy is cancelled like any other', async () => {
      citrineos.correct(23)
      await sync()
      expect(await badge()).toBe(2)

      ;({ id: cancellationId } = await api.mutate<{ id: string }>('invoices.cancel', {
        id: invoiceId,
        reason: 'Zählerstand korrigiert',
      }))

      expect((await invoice()).state).toBe('cancelled')
    })

    it('ends with the Invoice: its Discrepancies are closed with it', async () => {
      expect(await discrepancies()).toEqual([])
      expect(await badge()).toBe(0)
      expect((await invoice(cancellationId)).discrepancies).toEqual([])
      expect(await badge(cancellationId)).toBe(0)
      const { rows } = await sql(
        `SELECT count(*)::int AS open FROM discrepancies WHERE ended_at IS NULL`,
      )
      expect(rows[0].open).toBe(0)
    })

    it('is not raised on a cancelled Invoice: the copy follows CitrineOS again', async () => {
      await sync()

      expect(await discrepancies()).toEqual([])
      expect((await invoice(cancellationId)).discrepancies).toEqual([])
      expect(await copy()).toMatchObject({ meterStopWh: 1_530_250, condition: 'uninvoiced' })
      expect((await pdf()).equals(original)).toBe(true)
    })
  })
})

describe('a Discrepancy on an issued Charging Receipt', () => {
  const citrineos = winterCitrineos()
  let t: TestApp
  let browser: Browser
  let api: Api
  let cardId: string
  let customerId: string
  let assignmentId: string
  let receiptId: string
  let original: Buffer
  let frozen: string

  const sql = (text: string, values: unknown[] = []) => t.database.pool.query(text, values)
  const receipt = () => api.query<Document>('chargingReceipts.get', { id: receiptId })
  const discrepancies = async () => (await receipt()).discrepancies
  const badge = async () =>
    (await api.query<Listed[]>('chargingReceipts.list')).find((each) => each.id === receiptId)
      ?.openDiscrepancies
  const sync = () => api.mutate('sync.run')
  const pdf = async () =>
    (
      await t.app.inject({
        method: 'GET',
        url: `/files/charging-receipts/${receiptId}/charging-receipt.pdf`,
        cookies: browser.cookies(),
      })
    ).rawPayload
  /** The stored Charging Receipt and its lines as text. */
  const stored = async () => {
    const { rows } = await sql(
      `SELECT (to_jsonb(r) - 'pdf')::text || md5(r.pdf) ||
         (SELECT jsonb_agg(to_jsonb(l) ORDER BY l.position)::text
            FROM charging_receipt_lines l WHERE l.charging_receipt_id = r.id) AS document
       FROM charging_receipts r WHERE r.id = $1`,
      [receiptId],
    )
    return rows[0].document as string
  }
  const householdPrice = (validFrom: string, price: string) =>
    api.mutate('assignments.setHouseholdPrice', { id: assignmentId, validFrom, price })

  beforeAll(async () => {
    ;({ t, browser, api, cardId } = await start(citrineos))
    ;({ id: customerId } = await api.mutate<{ id: string }>('customers.create', {
      kind: 'private',
      name: 'Erika Mustermann',
      street: 'Heidestraße 17',
      postalCode: '51147',
      city: 'Köln',
      country: 'DE',
      defaultBillingMode: 'receiptOnly',
    }))
    ;({ id: assignmentId } = await api.mutate<{ id: string }>('assignments.create', {
      customerId,
      authorizationId: cardId,
      validFrom: '2026-11-01',
      costBasis: { method: 'householdSupplierPrice', householdPrice: '0.3000' },
      vehicleReference: 'K-EM 1234 E',
    }))
    const { ids } = await api.mutate<{ ids: string[] }>('chargingReceipts.createDrafts', {
      assignmentId,
      period: december,
    })
    receiptId = ids[0] as string
    await api.mutate('chargingReceipts.issue', { id: receiptId })
    original = await pdf()
    frozen = await stored()
  })

  afterAll(() => t.stop())

  it('has none after Issue, and none from a household price that begins after its lines', async () => {
    await householdPrice('2027-01-01', '0.4000')
    await sync()

    expect(await discrepancies()).toEqual([])
    expect(await badge()).toBe(0)
  })

  describe('when a household price change covers the start day of a line', () => {
    it('is raised on that line with the frozen and the current price, and on no other', async () => {
      await householdPrice('2026-12-15', '0.3500')

      expect(await discrepancies()).toEqual([
        expect.objectContaining({
          cause: 'householdPrice',
          field: 'householdPrice',
          position: 2,
          oldValue: 3000,
          newValue: 3500,
          acknowledgement: null,
        }),
      ])
      expect(await badge()).toBe(1)
    })

    it('never changes the document: the Charging Receipt, its lines and its PDF stay byte-identical', async () => {
      expect(await stored()).toBe(frozen)
      expect((await pdf()).equals(original)).toBe(true)
    })

    it('covers every line once the price of the first day changes', async () => {
      await householdPrice('2026-11-01', '0.3100')

      const found = await discrepancies()
      expect(found.map((each) => [each.position, each.oldValue, each.newValue])).toEqual([
        [1, 3000, 3100],
        [2, 3000, 3500],
      ])
    })

    it('disappears by itself when the prices are again what the Charging Receipt froze', async () => {
      await api.mutate('assignments.removeHouseholdPrice', {
        id: assignmentId,
        validFrom: '2026-12-15',
      })
      expect((await discrepancies()).map((each) => each.position)).toEqual([1, 2])
      await householdPrice('2026-11-01', '0.3000')

      expect(await discrepancies()).toEqual([])
      expect(await badge()).toBe(0)
    })
  })

  describe('when a sync finds a Transaction on it changed (UA-3)', () => {
    it('is raised, and the Charging Receipt and its PDF stay byte-identical', async () => {
      citrineos.december.endTime = '2026-12-20T12:30:00.000Z'

      await sync()

      expect(await discrepancies()).toEqual([
        expect.objectContaining({
          cause: 'sync',
          field: 'endedAt',
          position: 2,
          oldValue: '2026-12-20T12:00:00.000Z',
          newValue: '2026-12-20T12:30:00.000Z',
        }),
      ])
      expect(await stored()).toBe(frozen)
      expect((await pdf()).equals(original)).toBe(true)
    })

    it('disappears by itself when CitrineOS returns to what the Charging Receipt says', async () => {
      citrineos.december.endTime = '2026-12-20T12:00:00.000Z'

      await sync()

      expect(await discrepancies()).toEqual([])
    })
  })

  describe('when an Assignment change takes a Transaction away from its Assignment', () => {
    it('is raised with the Assignment of the Charging Receipt and where the Transaction belongs now', async () => {
      // The API keeps an Assignment covering what is issued; whatever ends it earlier is found.
      await sql(`UPDATE assignments SET valid_to = '2026-12-15' WHERE id = $1`, [assignmentId])

      await sync()

      expect(await discrepancies()).toEqual([
        expect.objectContaining({
          cause: 'assignment',
          field: 'belonging',
          position: 2,
          oldValue: {
            kind: 'assigned',
            customerId,
            customerName: 'Erika Mustermann',
            customerNumber: 10001,
            billingMode: 'receiptOnly',
          },
          newValue: { kind: 'unassigned' },
        }),
      ])
      expect(await badge()).toBe(1)
    })
  })

  describe('when the Charging Receipt is withdrawn', () => {
    it('ends with it: its Discrepancies are closed, the acknowledged ones too', async () => {
      await householdPrice('2026-11-01', '0.3200')
      const [first] = await discrepancies()
      await api.mutate('discrepancies.acknowledge', { id: first?.id })
      expect(await discrepancies()).toHaveLength(3)
      expect(await badge()).toBe(2)

      await api.mutate('chargingReceipts.withdraw', { id: receiptId, reason: 'Falscher Preis' })

      expect((await receipt()).state).toBe('withdrawn')
      expect(await discrepancies()).toEqual([])
      expect(await badge()).toBe(0)
      expect(await refusalOf(api.mutate('discrepancies.acknowledge', { id: first?.id }))).toBe(
        'discrepancyNotOpen',
      )
    })

    it('is not raised on a withdrawn Charging Receipt, whose PDF stays as it was issued', async () => {
      await householdPrice('2026-11-01', '0.3300')
      citrineos.correct(21)
      await sync()

      expect(await discrepancies()).toEqual([])
      expect((await pdf()).equals(original)).toBe(true)
    })
  })
})
