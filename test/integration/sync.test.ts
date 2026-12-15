import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { dayOf } from '../../src/server/billing/rules.ts'
import {
  type CitrineosReader,
  type CitrineosSnapshot,
  citrineosAdapter,
  citrineosQueries,
} from '../../src/server/citrineos/adapter.ts'
import { stations, transactions } from '../../src/server/db/schema.ts'
import { syncOperation } from '../../src/server/sync/sync.ts'
import { type Api, apiOf } from '../support/api.ts'
import { accessClaim, startTestApp, type TestApp, timeZone } from '../support/app.ts'
import {
  fakeHasura,
  recordedIntrospection,
  recordedTables,
  withoutField,
} from '../support/fake-hasura.ts'
import { operatorMasterData } from '../support/operator.ts'

const version = '2.1.0'
const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: [accessClaim.value] },
}
const hour = 60 * 60 * 1000

type Row = Record<string, unknown>
type Status = {
  lastSuccessAt: string | null
  stale: boolean
  problem: Row | null
}

/** A CitrineOS the test swaps for another one between two syncs. */
function swappable(first: CitrineosReader) {
  const reader: CitrineosReader = {
    missingFromSchema: () => citrineos.now.missingFromSchema(),
    read: () => citrineos.now.read(),
  }
  const citrineos = { now: first, reader }
  return citrineos
}

async function loggedIn(t: TestApp): Promise<Api> {
  t.provider.signInAs(erika)
  const browser = t.openBrowser()
  await browser.get('/auth/login')
  return apiOf(t.app, browser)
}

const copyOf = async (api: Api, citrineosTransactionId: string) =>
  (await api.query<Row[]>('transactions.list')).find(
    (copy) => copy.citrineosTransactionId === citrineosTransactionId,
  )

describe('the sync status', () => {
  const recorded = citrineosAdapter(fakeHasura(version).transport)
  const citrineos = swappable(recorded)
  let t: TestApp
  let api: Api

  beforeAll(async () => {
    t = await startTestApp({ citrineos: citrineos.reader })
    api = await loggedIn(t)
  })
  afterAll(() => t.stop())

  it('knows no successful sync before the first one, and warns of nothing', async () => {
    expect(await api.query('sync.status')).toEqual({
      lastSuccessAt: null,
      stale: false,
      problem: null,
    })
  })

  it('shows the time of the last successful sync', async () => {
    await api.mutate('sync.run')

    expect(await api.query('sync.status')).toEqual({
      lastSuccessAt: '2027-03-01T08:00:00.000Z',
      stale: false,
      problem: null,
    })
  })

  it('warns once the last successful sync is older than 24 hours, not before', async () => {
    t.advanceClock(24 * hour)
    // The session has ended meanwhile: it lasts 12 hours.
    api = await loggedIn(t)
    expect((await api.query<Status>('sync.status')).stale).toBe(false)

    t.advanceClock(1)
    expect(await api.query('sync.status')).toEqual({
      lastSuccessAt: '2027-03-01T08:00:00.000Z',
      stale: true,
      problem: null,
    })
  })

  it('shows the error of a failed sync and keeps the time of the last successful one', async () => {
    citrineos.now = citrineosAdapter(async () => {
      throw new Error("CitrineOS's Hasura answered with status 503")
    })

    await expect(api.mutate('sync.run')).rejects.toThrow('syncFailed')

    expect(await api.query('sync.status')).toEqual({
      lastSuccessAt: '2027-03-01T08:00:00.000Z',
      stale: true,
      problem: {
        kind: 'failed',
        at: '2027-03-02T08:00:00.001Z',
        message: "CitrineOS's Hasura answered with status 503",
      },
    })
    expect(await api.query<Row[]>('transactions.list')).toHaveLength(3)
  })

  it('drops the error and the warning with the next sync that succeeds', async () => {
    citrineos.now = recorded
    t.advanceClock(hour)

    await api.mutate('sync.run')

    expect(await api.query('sync.status')).toEqual({
      lastSuccessAt: '2027-03-02T09:00:00.001Z',
      stale: false,
      problem: null,
    })
  })

  describe('when the schema of CitrineOS lacks a field the adapter reads', () => {
    const changed = fakeHasura(
      version,
      recordedTables(version),
      withoutField(
        withoutField(recordedIntrospection(version), 'Transactions', 'stoppedReason'),
        'ChargingStations',
        'protocol',
      ),
    )

    it('stops before reading anything and names what is missing', async () => {
      citrineos.now = citrineosAdapter(changed.transport)

      await expect(api.mutate('sync.run')).rejects.toThrow('syncSchemaMismatch')

      expect(changed.queries).toEqual([citrineosQueries.schema])
      expect(await api.query('sync.status')).toEqual({
        lastSuccessAt: '2027-03-02T09:00:00.001Z',
        stale: false,
        problem: {
          kind: 'schemaMismatch',
          at: '2027-03-02T09:00:00.001Z',
          missing: ['Transactions.stoppedReason', 'ChargingStations.protocol'],
        },
      })
    })

    it('keeps the rest of the application working on the copy', async () => {
      expect(await api.query<Row[]>('transactions.list')).toHaveLength(3)
      expect(await api.query<Row[]>('authorizations.list')).toHaveLength(2)
      const customer = await api.mutate<{ customerNumber: number }>('customers.create', {
        kind: 'private',
        name: 'Erika Mustermann',
        street: '',
        postalCode: '',
        city: '',
        country: 'DE',
      })
      expect(customer.customerNumber).toBe(10001)
    })

    it('checks again before every sync, and syncs once nothing is missing', async () => {
      await expect(api.mutate('sync.run')).rejects.toThrow('syncSchemaMismatch')
      expect(changed.queries).toEqual([citrineosQueries.schema, citrineosQueries.schema])

      const restored = fakeHasura(version)
      citrineos.now = citrineosAdapter(restored.transport)
      await api.mutate('sync.run')

      // The recorded CitrineOS holds a Transaction without an Authorization: its token is in the log.
      expect(restored.queries).toEqual([
        citrineosQueries.schema,
        citrineosQueries.snapshot,
        citrineosQueries.rawTokens,
      ])
      expect((await api.query<Status>('sync.status')).problem).toBeNull()
    })
  })
})

describe('the background poll at startup', () => {
  let t: TestApp | undefined
  afterAll(() => t?.stop())

  it('syncs without anyone asking, and carries no User', async () => {
    t = await startTestApp({
      citrineos: citrineosAdapter(fakeHasura(version).transport),
      poll: true,
    })
    const api = await loggedIn(t)

    await vi.waitFor(async () =>
      expect(await api.query('sync.status')).toEqual({
        lastSuccessAt: '2027-03-01T08:00:00.000Z',
        stale: false,
        problem: null,
      }),
    )
    expect(await api.query<Row[]>('transactions.list')).toHaveLength(3)
  })

  it('finds a schema mismatch before any sync is asked for', async () => {
    await t?.stop()
    t = await startTestApp({
      citrineos: citrineosAdapter(
        fakeHasura(
          version,
          recordedTables(version),
          withoutField(recordedIntrospection(version), 'query_root', 'Locations'),
        ).transport,
      ),
      poll: true,
    })
    const api = await loggedIn(t)

    await vi.waitFor(async () =>
      expect(await api.query('sync.status')).toEqual({
        lastSuccessAt: null,
        stale: false,
        problem: { kind: 'schemaMismatch', at: '2027-03-01T08:00:00.000Z', missing: ['Locations'] },
      }),
    )
    expect(await api.query<Row[]>('transactions.list')).toEqual([])
  })
})

describe('two syncs at once', () => {
  let t: TestApp
  let api: Api
  let entered: () => void
  let release: () => void
  const isReading = new Promise<void>((resolve) => {
    entered = resolve
  })
  const mayFinish = new Promise<void>((resolve) => {
    release = resolve
  })
  const recorded = citrineosAdapter(fakeHasura(version).transport)
  /** A CitrineOS that takes its time: it answers only once the test lets it. */
  const slow: CitrineosReader = {
    missingFromSchema: () => recorded.missingFromSchema(),
    async read() {
      entered()
      await mayFinish
      return recorded.read()
    },
  }

  beforeAll(async () => {
    t = await startTestApp({ citrineos: slow })
    api = await loggedIn(t)
  })
  afterAll(() => t.stop())

  it('never overlap: the second is answered with "sync running" and does nothing', async () => {
    const first = api.mutate('sync.run')
    await isReading

    await expect(api.mutate('sync.run')).rejects.toThrow('syncRunning')
    // The poll of another process on the same database is kept out by the same lock.
    const poll = syncOperation(t.database.db, recorded, () => new Date(), timeZone)
    expect(await poll.run()).toEqual({ outcome: 'running' })

    expect(await api.query<Row[]>('transactions.list')).toEqual([])
    expect(await api.query('sync.status')).toEqual({
      lastSuccessAt: null,
      stale: false,
      problem: null,
    })

    release()
    expect(await first).toEqual({ transactions: 3, authorizations: 2, stations: 2 })
    expect(await api.query<Row[]>('transactions.list')).toHaveLength(3)
  })

  it('run one after the other again once the first has ended', async () => {
    expect(await api.mutate('sync.run')).toEqual({
      transactions: 0,
      authorizations: 2,
      stations: 2,
    })
  })
})

describe('a sync that fails halfway', () => {
  const recorded = citrineosAdapter(fakeHasura(version).transport)
  const citrineos = swappable(recorded)
  let t: TestApp
  let api: Api

  const stationNames = async () =>
    (await t.database.db.select({ name: stations.name }).from(stations))
      .map((station) => station.name)
      .sort()

  beforeAll(async () => {
    t = await startTestApp({ citrineos: citrineos.reader })
    api = await loggedIn(t)
    await api.mutate('sync.run')
  })
  afterAll(() => t.stop())

  it('leaves no partial change: neither Stations, Authorizations nor Transactions', async () => {
    const before = await api.query('transactions.list')
    const snapshot = await recorded.read()
    const [first, second] = snapshot.transactions as [
      CitrineosSnapshot['transactions'][number],
      CitrineosSnapshot['transactions'][number],
    ]
    citrineos.now = {
      missingFromSchema: async () => [],
      read: async () => ({
        stations: snapshot.stations.map((station) => ({ ...station, name: 'RENAMED' })),
        authorizations: [
          ...snapshot.authorizations,
          {
            citrineosId: 99,
            tokenValue: 'NEW',
            tokenType: null,
            status: null,
            citrineosName: null,
          },
        ],
        transactions: [
          { ...first, stationName: 'RENAMED' },
          { ...second, citrineosId: 98, transactionId: 'new' },
          // The database refuses this one, after everything above has been written.
          { ...second, citrineosId: 97, transactionId: null as unknown as string },
        ],
      }),
    }
    t.advanceClock(hour)

    await expect(api.mutate('sync.run')).rejects.toThrow('syncFailed')

    expect(await stationNames()).toEqual(['SIM-16', 'SIM-201'])
    expect(await api.query<Row[]>('authorizations.list')).toHaveLength(2)
    expect(await api.query('transactions.list')).toEqual(before)
    expect(await api.query<Status>('sync.status')).toMatchObject({
      lastSuccessAt: '2027-03-01T08:00:00.000Z',
      problem: { kind: 'failed', at: '2027-03-01T09:00:00.000Z' },
    })
  })

  it('is made up for by the next sync', async () => {
    citrineos.now = recorded

    expect(await api.mutate('sync.run')).toEqual({
      transactions: 0,
      authorizations: 2,
      stations: 2,
    })
    expect((await api.query<Status>('sync.status')).problem).toBeNull()
  })
})

describe('changes CitrineOS makes after the import', () => {
  const tables = recordedTables(version)
  const plain = tables.Transactions.find((row) => row.transactionId === '1') as Row & {
    startTime: string
  }
  const ocpp201 = '3f1c2a50-0000-4000-8000-000000000001'
  let t: TestApp
  let api: Api

  const storedCopy = async (citrineosTransactionId: string) => {
    const [row] = await t.database.db
      .select()
      .from(transactions)
      .where(eq(transactions.citrineosTransactionId, citrineosTransactionId))
    return row
  }

  beforeAll(async () => {
    t = await startTestApp({ citrineos: citrineosAdapter(fakeHasura(version, tables).transport) })
    api = await loggedIn(t)
    await api.mutate('sync.run')
  })
  afterAll(() => t.stop())

  it('reach the copy of a Transaction on no issued document, in every copied field', async () => {
    const before = await storedCopy('1')
    Object.assign(plain, {
      authorizationId: 2,
      startTime: '2027-01-05T10:00:00+00:00',
      endTime: '2027-01-05T12:30:00+00:00',
      totalKwh: 8,
      stoppedReason: 'Remote',
      StartTransaction: { meterStart: 1_500_100 },
      StopTransaction: { meterStop: 1_508_100, idTokenValue: 'ABCDEF' },
    })
    Object.assign(tables.ChargingStations.find((row) => row.id === 2) ?? {}, {
      ocppConnectionName: 'HOF-1',
    })
    Object.assign(tables.Evses[0] ?? {}, { evseId: 'DE*821*E4050*1' })
    Object.assign(tables.Locations[0] ?? {}, {
      name: 'Neuer Hof',
      address: 'Neue Straße 2',
      postalCode: '54321',
      city: 'Neustadt',
      country: 'AT',
    })

    // Nothing is new: the changed Transaction is the one already copied.
    expect(await api.mutate('sync.run')).toEqual({
      transactions: 0,
      authorizations: 2,
      stations: 2,
    })

    expect(await copyOf(api, '1')).toMatchObject({
      id: before?.id,
      startedAt: '2027-01-05T10:00:00.000Z',
      endedAt: '2027-01-05T12:30:00.000Z',
      stationName: 'HOF-1',
      label: '04F6E5D4C3B2A1',
      meterStartWh: 1_500_100,
      meterStopWh: 1_508_100,
      quantity: '8.000',
    })
    expect(await storedCopy('1')).toMatchObject({
      rawToken: 'ABCDEF',
      citrineosTotalKwh: 8,
      stopReason: 'Remote',
      stationName: 'HOF-1',
      evseId: 'DE*821*E4050*1',
      locationName: 'Neuer Hof',
      locationStreet: 'Neue Straße 2',
      locationPostalCode: '54321',
      locationCity: 'Neustadt',
      locationCountry: 'AT',
    })
    expect(
      await t.database.db.select({ name: stations.name }).from(stations).orderBy(stations.name),
    ).toEqual([{ name: 'HOF-1' }, { name: 'SIM-201' }])
  })

  it('reach a Transaction that is on a Draft: a Draft is no issued document', async () => {
    const startDay = dayOf(new Date(plain.startTime), timeZone)
    const customer = await api.mutate<{ id: string }>('customers.create', {
      kind: 'private',
      name: 'Erika Mustermann',
      street: 'Heidestraße 17',
      postalCode: '51147',
      city: 'Köln',
      country: 'DE',
    })
    const authorization = (
      await api.query<{ id: string; tokenValue: string }[]>('authorizations.list')
    ).find((a) => a.tokenValue === '04F6E5D4C3B2A1')
    await api.mutate('assignments.create', {
      customerId: customer.id,
      authorizationId: authorization?.id,
    })
    await api.mutate('priceVersions.create', { validFrom: startDay, energyPrice: '0.5' })
    await api.mutate('operator.save', operatorMasterData())
    const draft = await api.mutate<{ id: string }>('invoices.createDraft', {
      customerId: customer.id,
      period: { from: '2027-01-01', to: '2027-01-31' },
    })

    plain.StopTransaction = { meterStop: 1_510_100, idTokenValue: 'ABCDEF' }
    plain.totalKwh = 10
    await api.mutate('sync.run')

    expect(await copyOf(api, '1')).toMatchObject({ meterStopWh: 1_510_100, quantity: '10.000' })

    // The next test needs it issued.
    await api.mutate('invoices.issue', { id: draft.id })
  })

  it('keep the Station and the Location of a Transaction when CitrineOS has deleted them', async () => {
    const before = await storedCopy(ocpp201)
    expect(before).toMatchObject({ stationName: 'SIM-201', citrineosStationId: 3 })
    expect(before?.locationName).not.toBeNull()
    expect(before?.citrineosEvseId).not.toBeNull()
    const row = tables.Transactions.find((each) => each.transactionId === ocpp201) as Row
    const { stationId, locationId, evseId } = row
    Object.assign(row, { stationId: null, locationId: null, evseId: null })

    await api.mutate('sync.run')

    expect(await storedCopy(ocpp201)).toEqual(before)
    Object.assign(row, { stationId, locationId, evseId })
  })

  it('let a single part of the Location be cleared', async () => {
    const location = tables.Locations[0] as Row
    const { postalCode } = location
    location.postalCode = null

    await api.mutate('sync.run')

    expect(await storedCopy(ocpp201)).toMatchObject({
      locationPostalCode: null,
      locationName: location.name,
    })
    location.postalCode = postalCode
    await api.mutate('sync.run')
  })

  it('leave the copy of a Transaction on an issued document untouched', async () => {
    const before = await storedCopy('1')
    Object.assign(plain, {
      authorizationId: 1,
      startTime: '2027-01-06T10:00:00+00:00',
      totalKwh: 99,
      stoppedReason: 'Other',
      StartTransaction: { meterStart: 1 },
      StopTransaction: { meterStop: 2, idTokenValue: null },
    })
    Object.assign(tables.ChargingStations.find((row) => row.id === 2) ?? {}, {
      ocppConnectionName: 'HOF-2',
    })
    Object.assign(tables.Locations[0] ?? {}, { name: 'Dritter Hof', city: 'Altstadt' })

    await api.mutate('sync.run')

    expect(await storedCopy('1')).toEqual(before)
    // The Station itself, which is on no document, follows CitrineOS all the same.
    expect(
      await t.database.db.select({ name: stations.name }).from(stations).orderBy(stations.name),
    ).toEqual([{ name: 'HOF-2' }, { name: 'SIM-201' }])
    expect((await api.query<Status>('sync.status')).problem).toBeNull()
  })

  it('keep the copy of a Transaction that has gone from CitrineOS, with no warning', async () => {
    const before = await storedCopy(ocpp201)
    tables.Transactions = tables.Transactions.filter((row) => row.transactionId !== ocpp201)
    // Its Station and Location go with it; the copy holds what it needs of them.
    tables.ChargingStations = tables.ChargingStations.filter((row) => row.id !== 3)

    expect(await api.mutate('sync.run')).toEqual({
      transactions: 0,
      authorizations: 2,
      stations: 1,
    })

    expect(before?.stationName).toBe('SIM-201')
    expect(await storedCopy(ocpp201)).toEqual(before)
    expect(await api.query<Row[]>('transactions.list')).toHaveLength(3)
    expect(await api.query('sync.status')).toEqual({
      lastSuccessAt: '2027-03-01T08:00:00.000Z',
      stale: false,
      problem: null,
    })
  })
})
