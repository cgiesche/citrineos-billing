import { describe, expect, it } from 'vitest'
import {
  citrineosFixtureNames,
  loadCitrineosFixture,
  recordedCitrineosVersions,
} from '../support/citrineos-fixtures.ts'
import { cast } from './scenarios.ts'

type Row = Record<string, unknown>
type TransactionRow = Row & {
  StartTransaction: Row | null
  StopTransaction: Row | null
  TransactionEvents: Row[]
  MeterValues: (Row & { sampledValue: Row[] })[]
}

const ENERGY_REGISTER = 'Energy.Active.Import.Register'

it('has fixtures for CitrineOS 2.1.0, the tested version', () => {
  expect(recordedCitrineosVersions()).toContain('2.1.0')
})

describe.each(recordedCitrineosVersions())('fixtures of CitrineOS %s', (version) => {
  const rows = <T = Row>(fixture: string, table: string) =>
    loadCitrineosFixture(version, fixture).response.data[table] as T[]

  const transactions = rows<TransactionRow>('transactions', 'Transactions')
  const authorizations = rows('authorizations', 'Authorizations')
  const stations = rows('stations', 'ChargingStations')
  const locations = rows('locations', 'Locations')
  const ocppMessages = rows<Row & { payload: Row }>('ocpp-messages', 'OCPPMessages')

  const protocolOf = (transaction: Row) =>
    stations.find((station) => station.id === transaction.stationId)?.protocol
  const finished = (protocol: string) =>
    transactions.filter((t) => t.isActive === false && protocolOf(t) === protocol)
  const energyRegisterValues = (transaction: TransactionRow) =>
    transaction.MeterValues.flatMap((meterValue) => meterValue.sampledValue)
      .filter((sample) => sample.measurand === ENERGY_REGISTER)
      .map((sample) => sample.value)

  it('holds the introspection result and every response without a Hasura error', () => {
    const names = citrineosFixtureNames(version)

    expect(names.sort()).toEqual([
      'authorizations',
      'introspection',
      'locations',
      'ocpp-messages',
      'records-without-transaction',
      'stations',
      'transactions',
    ])
    for (const name of names) {
      const fixture = loadCitrineosFixture(version, name)
      expect(fixture.query, name).not.toBe('')
      expect(fixture.response.errors, name).toBeUndefined()
      expect(fixture.response.data, name).toBeTypeOf('object')
    }
  })

  it('describes every table the responses come from in the introspection result', () => {
    const schema = loadCitrineosFixture(version, 'introspection').response.data.__schema as {
      types: { name: string; fields: { name: string }[] | null }[]
    }
    const fieldsOf = (table: string) =>
      schema.types.find((type) => type.name === table)?.fields?.map((field) => field.name) ?? []

    expect(fieldsOf('Transactions')).toEqual(
      expect.arrayContaining(Object.keys(transactions[0] ?? {})),
    )
    expect(fieldsOf('Authorizations')).toEqual(
      expect.arrayContaining(Object.keys(authorizations[0] ?? {})),
    )
    expect(fieldsOf('ChargingStations')).toEqual(
      expect.arrayContaining(Object.keys(stations[0] ?? {})),
    )
    expect(fieldsOf('Locations')).toEqual(expect.arrayContaining(Object.keys(locations[0] ?? {})))
  })

  it('has a finished OCPP 1.6 Transaction started with a known Authorization, with its start and stop records', () => {
    const found = finished('ocpp1.6').filter((t) => t.authorizationId !== null)

    expect(found).not.toHaveLength(0)
    for (const transaction of found) {
      expect(authorizations.map((a) => a.id)).toContain(transaction.authorizationId)
      expect(transaction.StartTransaction?.meterStart).toBeTypeOf('number')
      expect(transaction.StopTransaction?.meterStop).toBeTypeOf('number')
    }
  })

  it('has a finished Transaction started with a token unknown to CitrineOS (UA-1)', () => {
    const found = transactions.filter((t) => t.isActive === false && t.authorizationId === null)

    expect(found).not.toHaveLength(0)
    for (const transaction of found) {
      // The token is on no record of the Transaction, only in the log of OCPP messages.
      const started = ocppMessages.find(
        (message) =>
          message.action === 'TransactionEvent' &&
          message.payload.eventType === 'Started' &&
          (message.payload.transactionInfo as Row).transactionId === transaction.transactionId,
      )
      const token = (started?.payload.idToken as Row | undefined)?.idToken
      expect(token).toBe(cast.unknownToken)
      expect(authorizations.map((a) => a.idToken)).not.toContain(token)
    }
  })

  it('shows that an OCPP 1.6 start with a token unknown to CitrineOS leaves nothing behind (UA-1)', () => {
    const refusedStart = ocppMessages.find(
      (message) =>
        message.action === 'StartTransaction' && message.payload.idTag === cast.unknownToken,
    )
    const answer = ocppMessages.find(
      (message) => message.requestMessageId === refusedStart?.id && message.origin === 'csms',
    )

    expect(refusedStart).toBeDefined()
    expect(answer?.payload).toEqual({ idTagInfo: { status: 'Invalid' }, transactionId: 0 })
    expect(
      transactions.filter((t) => protocolOf(t) === 'ocpp1.6' && t.authorizationId === null),
    ).toEqual([])
    expect(loadCitrineosFixture(version, 'records-without-transaction').response.data).toEqual({
      StartTransactions: [],
      StopTransactions: [],
      MeterValues: [],
    })
  })

  it('has a finished OCPP 2.0.1 Transaction with its energy register values (UA-2)', () => {
    const found = finished('ocpp2.0.1')

    expect(found).not.toHaveLength(0)
    for (const transaction of found) {
      expect(transaction.TransactionEvents.map((event) => event.eventType)).toEqual(
        expect.arrayContaining(['Started', 'Ended']),
      )
      const values = energyRegisterValues(transaction)
      expect(values.length).toBeGreaterThanOrEqual(2)
      for (const value of values) expect(value).toBeTypeOf('number')
    }
  })

  it('has a Transaction that is still running', () => {
    const running = transactions.filter((t) => t.isActive === true)

    expect(running).not.toHaveLength(0)
    for (const transaction of running) expect(transaction.endTime).toBeNull()
  })

  it('has an Authorization with a name entry in additionalInfo and one without', () => {
    const hasName = (authorization: Row) =>
      Array.isArray(authorization.additionalInfo) &&
      authorization.additionalInfo.some((entry: Row) => entry.type === 'name')

    expect(authorizations.filter(hasName)).not.toHaveLength(0)
    expect(authorizations.filter((a) => !hasName(a))).not.toHaveLength(0)
  })

  it('has the Stations with name and protocol, and the Location of every Transaction', () => {
    expect(stations.map((station) => station.protocol).sort()).toEqual(['ocpp1.6', 'ocpp2.0.1'])
    for (const transaction of transactions) {
      expect(locations.map((location) => location.id)).toContain(transaction.locationId)
    }
  })

  it('holds nothing but what the simulated Stations and the capture put into the test CitrineOS', () => {
    const { named, unnamed } = cast.authorizations

    expect(stations.map((station) => station.ocppConnectionName).sort()).toEqual(
      Object.values(cast.stations)
        .map((station) => station.name)
        .sort(),
    )
    expect(authorizations.map((a) => a.idToken).sort()).toEqual(
      [named.idToken, unnamed.idToken].sort(),
    )
    expect(locations.map((location) => location.name)).toEqual([cast.location.name])
    expect(new Set(ocppMessages.map((message) => message.stationId))).toEqual(
      new Set(stations.map((station) => station.id)),
    )
  })
})
