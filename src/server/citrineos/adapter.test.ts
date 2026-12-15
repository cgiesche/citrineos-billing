import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { Kind, parse } from 'graphql'
import { describe, expect, it } from 'vitest'
import { loadCitrineosFixture } from '../../../test/support/citrineos-fixtures.ts'
import {
  fakeHasura,
  recordedIntrospection,
  recordedTables,
  withoutField,
} from '../../../test/support/fake-hasura.ts'
import { startFakeOidcProvider } from '../../../test/support/fake-oidc-provider.ts'
import { citrineosAdapter, citrineosQueries, hasuraTransport } from './adapter.ts'

const version = '2.1.0'

/** The recorded row of the plain OCPP 1.6 Transaction; its times change with every capture. */
const recorded16 = (
  loadCitrineosFixture(version, 'transactions').response.data.Transactions as {
    transactionId: string
    startTime: string
    endTime: string
  }[]
).find((row) => row.transactionId === '1')

describe(`CitrineOS adapter against the fixtures of CitrineOS ${version}`, () => {
  const read = (tables = recordedTables(version)) =>
    citrineosAdapter(fakeHasura(version, tables).transport).read()

  it('reads every Transaction CitrineOS marks finished and no running one', async () => {
    const { transactions } = await read()

    expect(transactions.map((t) => t.transactionId)).toEqual([
      '1',
      '3f1c2a50-0000-4000-8000-000000000001',
      '3f1c2a50-0000-4000-8000-000000000002',
    ])
  })

  it('reads the plain OCPP 1.6 Transaction with exactly the fields of the copy', async () => {
    const { transactions } = await read()

    expect(transactions.find((t) => t.transactionId === '1')).toEqual({
      citrineosId: 2,
      transactionId: '1',
      citrineosStationId: 2,
      citrineosAuthorizationId: 1,
      rawToken: null,
      startedAt: new Date(recorded16?.startTime ?? ''),
      endedAt: new Date(recorded16?.endTime ?? ''),
      meterStartWh: 1_500_000,
      meterStopWh: 1_507_250,
      totalKwh: 7.25,
      stopReason: 'Local',
      stationName: 'SIM-16',
      evse: { citrineosId: 1, evseId: null, number: null },
      location: {
        name: 'Musterhof',
        street: 'Musterstraße 1',
        postalCode: '12345',
        city: 'Musterstadt',
        country: 'DE',
      },
    })
  })

  it('takes the readings in Wh from the start and stop records, not the kWh of the Transaction row', async () => {
    const tables = recordedTables(version)
    const row = tables.Transactions.find((t) => t.transactionId === '1')
    // CitrineOS keeps `Transactions.meterStart` in kWh; a wrong one must not reach the copy.
    if (row) row.meterStart = 99

    const { transactions } = await read(tables)

    expect(transactions[0]).toMatchObject({ meterStartWh: 1_500_000, meterStopWh: 1_507_250 })
  })

  it('still reads the readings of a Transaction whose Station CitrineOS has deleted', async () => {
    const tables = recordedTables(version)
    const row = tables.Transactions.find((t) => t.transactionId === '1')
    if (row) row.stationId = null

    const { transactions } = await read(tables)

    expect(transactions[0]).toMatchObject({
      citrineosStationId: null,
      stationName: null,
      meterStartWh: 1_500_000,
      meterStopWh: 1_507_250,
    })
  })

  it('reads the same readings whatever protocol the Station speaks by now', async () => {
    const before = await read(recordedTables(version))
    for (const protocol of ['ocpp1.6', 'ocpp2.0.1', null]) {
      const tables = recordedTables(version)
      for (const station of tables.ChargingStations) station.protocol = protocol

      expect((await read(tables)).transactions).toEqual(before.transactions)
    }
  })

  describe('the EVSE of a Transaction', () => {
    const evseOf = async (transactionId: string, tables: ReturnType<typeof recordedTables>) =>
      (await read(tables)).transactions.find((each) => each.transactionId === transactionId)?.evse
    const ocpp201Id = () =>
      recordedTables(version).Transactions.find(
        (row) => row.StartTransaction === null && row.isActive === false,
      )?.transactionId as string

    it('has its public EVSE ID, with or without separators', async () => {
      for (const evseId of ['DE*821*E4050*1', 'DE821E40501', ' DE*821*E4050*1 ']) {
        const tables = recordedTables(version)
        Object.assign(tables.Evses.find((evse) => evse.id === 1) ?? {}, { evseId })

        expect(await evseOf('1', tables)).toMatchObject({ evseId: evseId.trim(), number: null })
      }
    })

    it('has none where CitrineOS holds another text for it', async () => {
      for (const evseId of ['0b1f2c9e-6f57-4a3c-9a51-2f1f5f0a7c11', '1', 'links', '', null]) {
        const tables = recordedTables(version)
        Object.assign(tables.Evses.find((evse) => evse.id === 1) ?? {}, { evseId })

        expect((await evseOf('1', tables))?.evseId).toBeNull()
      }
    })

    it('has the number of its connector where an OCPP 1.6 Station has several', async () => {
      const tables = recordedTables(version)
      expect((await evseOf('1', tables))?.number).toBeNull()

      // CitrineOS makes one EVSE per connector. The EVSE numbers were typed in and count from 0.
      Object.assign(tables.Evses.find((evse) => evse.id === 1) ?? {}, { evseTypeId: 0 })
      tables.Evses.push({ id: 8, stationId: 2, evseTypeId: 1, evseId: null })
      tables.Connectors.push({ id: 81, stationId: 2, evseId: 8, connectorId: 2 })
      expect((await evseOf('1', tables))?.number).toBe(1)
      Object.assign(tables.Transactions.find((row) => row.transactionId === '1') ?? {}, {
        evseId: 8,
        connectorId: 81,
      })
      expect((await evseOf('1', tables))?.number).toBe(2)
    })

    it('has its own number where an OCPP 2.0.1 Station has several, not that of its connector', async () => {
      const tables = recordedTables(version)
      tables.Evses.push({ id: 9, stationId: 3, evseTypeId: 2, evseId: null })
      tables.Connectors.push({ id: 90, stationId: 3, evseId: 9, connectorId: 1 })
      Object.assign(tables.Transactions.find((row) => row.transactionId === ocpp201Id()) ?? {}, {
        evseId: 9,
        connectorId: 90,
      })

      expect(await evseOf(ocpp201Id(), tables)).toEqual({
        citrineosId: 9,
        evseId: null,
        number: 2,
      })
    })

    it('is absent when CitrineOS no longer holds it', async () => {
      const tables = recordedTables(version)
      tables.Evses = []

      expect(await evseOf('1', tables)).toBeNull()
    })
  })

  it('reads the end reading as missing when CitrineOS holds no stop record', async () => {
    const tables = recordedTables(version)
    const row = tables.Transactions.find((t) => t.transactionId === '1')
    if (row) row.StopTransaction = null

    const { transactions } = await read(tables)

    expect(transactions[0]).toMatchObject({ meterStartWh: 1_500_000, meterStopWh: null })
  })

  it('reads the raw token where the stop record holds one', async () => {
    const tables = recordedTables(version)
    const row = tables.Transactions.find((t) => t.transactionId === '1')
    if (row) row.StopTransaction = { ...(row.StopTransaction as object), idTokenValue: 'ABCDEF' }

    const { transactions } = await read(tables)

    expect(transactions[0]?.rawToken).toBe('ABCDEF')
  })

  describe('a Transaction without an Authorization (UA-1)', () => {
    const unknownToken = '3f1c2a50-0000-4000-8000-000000000002'
    const knownToken = '3f1c2a50-0000-4000-8000-000000000001'
    const of = (transactions: { transactionId: string }[], transactionId: string) =>
      transactions.find((t) => t.transactionId === transactionId)

    it('is read as one, with the raw token the Station sent, which CitrineOS holds in its log of OCPP messages only', async () => {
      const { transactions } = await read()

      expect(of(transactions, unknownToken)).toMatchObject({
        citrineosAuthorizationId: null,
        stationName: 'SIM-201',
        rawToken: 'DEADBEEF000001',
      })
    })

    it('is read without a raw token when the log no longer holds its messages', async () => {
      const tables = recordedTables(version)
      tables.OCPPMessages = tables.OCPPMessages.filter(
        (message) => !JSON.stringify(message.payload).includes(unknownToken),
      )

      const { transactions } = await read(tables)

      expect(of(transactions, unknownToken)).toMatchObject({
        citrineosAuthorizationId: null,
        rawToken: null,
      })
    })

    it('is read without a raw token when a log entry is not what a Station sends as a token', async () => {
      const tables = recordedTables(version)
      for (const message of tables.OCPPMessages) {
        const payload = message.payload as { idToken?: unknown } | null
        if (payload?.idToken) payload.idToken = 'DEADBEEF000001'
      }

      const { transactions } = await read(tables)

      expect(of(transactions, unknownToken)).toMatchObject({ rawToken: null })
    })

    it('does not take the token of a Transaction with the same id at another Station', async () => {
      const tables = recordedTables(version)
      for (const message of tables.OCPPMessages) message.stationId = 2

      const { transactions } = await read(tables)

      expect(of(transactions, unknownToken)).toMatchObject({ rawToken: null })
    })

    it('leaves the raw token of a Transaction with an Authorization to its stop record', async () => {
      const { transactions } = await read()

      expect(of(transactions, knownToken)).toMatchObject({
        citrineosAuthorizationId: 2,
        rawToken: null,
      })
    })

    it('asks the log only when a Transaction without an Authorization lacks its token', async () => {
      const tables = recordedTables(version)
      tables.Transactions = tables.Transactions.filter((row) => row.authorizationId !== null)
      const hasura = fakeHasura(version, tables)

      await citrineosAdapter(hasura.transport).read()

      expect(hasura.queries).toEqual([citrineosQueries.snapshot])
    })

    it('asks the log for nothing but the messages of Stations that carry a token', async () => {
      const hasura = fakeHasura(version)

      await citrineosAdapter(hasura.transport).read()

      expect(hasura.queries).toEqual([citrineosQueries.snapshot, citrineosQueries.rawTokens])
      expect(hasura.answered('OCPPMessages')).toEqual([27, 33, 37, 41, 49])
    })
  })

  describe('the readings of an OCPP 2.0.1 Transaction (UA-2)', () => {
    const first = '3f1c2a50-0000-4000-8000-000000000001'
    const second = '3f1c2a50-0000-4000-8000-000000000002'
    type MeterValue = {
      timestamp: string
      transactionEventId: number | null
      sampledValue: unknown
    }
    const readingsOf = async (transactionId: string, tables = recordedTables(version)) => {
      const { transactions } = await read(tables)
      const { meterStartWh, meterStopWh, totalKwh } =
        transactions.find((t) => t.transactionId === transactionId) ?? {}
      return { meterStartWh, meterStopWh, totalKwh }
    }
    /** The recorded tables after a change to the meter values of the first OCPP 2.0.1 Transaction. */
    const withMeterValues = (alter: (meterValues: MeterValue[]) => MeterValue[]) => {
      const tables = recordedTables(version)
      const row = tables.Transactions.find((t) => t.transactionId === first)
      if (!row) throw new Error('the fixture has lost its OCPP 2.0.1 Transaction')
      row.MeterValues = alter(row.MeterValues as MeterValue[])
      return tables
    }

    it('are the first and the last energy register value of its meter values, in whole Wh', async () => {
      // 820.000 kWh and 831.500 kWh on the simulated meter: 11.5 kWh, the total CitrineOS reports.
      expect(await readingsOf(first)).toEqual({
        meterStartWh: 820_000,
        meterStopWh: 831_500,
        totalKwh: 11.5,
      })
      expect(await readingsOf(second)).toEqual({
        meterStartWh: 831_500,
        meterStopWh: 834_500,
        totalKwh: 3,
      })
    })

    it('are the first and the last by the time of the Station, in whatever order CitrineOS answers', async () => {
      const tables = withMeterValues((meterValues) => [...meterValues].reverse())

      expect(await readingsOf(first, tables)).toMatchObject({
        meterStartWh: 820_000,
        meterStopWh: 831_500,
      })
    })

    it('are both missing when CitrineOS holds no register values for it', async () => {
      const tables = withMeterValues(() => [])

      expect(await readingsOf(first, tables)).toEqual({
        meterStartWh: null,
        meterStopWh: null,
        totalKwh: 11.5,
      })
    })

    it('are both missing when its meter values hold other measurands only', async () => {
      const tables = withMeterValues((meterValues) =>
        meterValues.map((sent) => ({
          ...sent,
          sampledValue: [{ value: 11_000, measurand: 'Power.Active.Import' }],
        })),
      )

      expect(await readingsOf(first, tables)).toMatchObject({
        meterStartWh: null,
        meterStopWh: null,
      })
    })

    it('are not taken from meter values that came with no event of the Transaction', async () => {
      const tables = withMeterValues((meterValues) =>
        meterValues.map((sent) => ({ ...sent, transactionEventId: null })),
      )

      expect(await readingsOf(first, tables)).toMatchObject({
        meterStartWh: null,
        meterStopWh: null,
      })
    })

    it('are still read when CitrineOS has deleted its Station', async () => {
      const tables = recordedTables(version)
      const row = tables.Transactions.find((t) => t.transactionId === first)
      if (row) row.stationId = null

      expect(await readingsOf(first, tables)).toMatchObject({
        meterStartWh: 820_000,
        meterStopWh: 831_500,
      })
    })
  })

  it('does not take the meter values of an OCPP 1.6 Transaction for its readings', async () => {
    const tables = recordedTables(version)
    const row = tables.Transactions.find((t) => t.transactionId === '1')
    // Without its records the samples in between are all that is left; they are no readings.
    if (row) Object.assign(row, { StartTransaction: null, StopTransaction: null })

    const { transactions } = await read(tables)

    expect(transactions[0]).toMatchObject({ meterStartWh: null, meterStopWh: null })
  })

  it('reads the Authorizations with token, type, status and the CitrineOS name', async () => {
    const { authorizations } = await read()

    expect(authorizations).toEqual([
      {
        citrineosId: 1,
        tokenValue: '04A1B2C3D4E5F6',
        tokenType: 'ISO14443',
        status: 'Accepted',
        citrineosName: 'Testkarte Blau',
      },
      {
        citrineosId: 2,
        tokenValue: '04F6E5D4C3B2A1',
        tokenType: 'ISO14443',
        status: 'Accepted',
        citrineosName: null,
      },
    ])
  })

  it.each([
    [
      'the first entry of type name that is not blank, trimmed',
      [
        { type: 'note', additionalIdToken: 'not a name' },
        { type: 'name', additionalIdToken: '   ' },
        { type: 'name', additionalIdToken: '  Dienstwagen 2 ' },
        { type: 'name', additionalIdToken: 'Later name' },
      ],
      'Dienstwagen 2',
    ],
    ['nothing when no entry is of type name', [{ type: 'note', additionalIdToken: 'x' }], null],
    ['nothing when the name is not a text', [{ type: 'name', additionalIdToken: 42 }], null],
    ['nothing when additionalInfo is no list', { type: 'name', additionalIdToken: 'x' }, null],
  ])('takes as the CitrineOS name %s', async (_, additionalInfo, expected) => {
    const tables = recordedTables(version)
    if (tables.Authorizations[0]) tables.Authorizations[0].additionalInfo = additionalInfo

    const { authorizations } = await read(tables)

    expect(authorizations[0]?.citrineosName).toBe(expected)
  })

  it('reads the Stations with name and protocol', async () => {
    const { stations } = await read()

    expect(stations).toEqual([
      {
        citrineosId: 2,
        name: 'SIM-16',
        protocol: 'ocpp1.6',
      },
      { citrineosId: 3, name: 'SIM-201', protocol: 'ocpp2.0.1' },
    ])
  })

  it('fails with what Hasura said when Hasura reports an error', async () => {
    const adapter = citrineosAdapter(async () => ({
      errors: [{ message: 'field "Transactions" not found in type: \'query_root\'' }],
    }))

    await expect(adapter.read()).rejects.toThrow(/Transactions.*not found/)
  })

  it('fails when an answer does not have the shape the adapter reads', async () => {
    const tables = recordedTables(version)
    if (tables.Transactions[0]) tables.Transactions[0].startTime = null

    await expect(read(tables)).rejects.toThrow(/CitrineOS/)
  })
})

describe(`what the sync compares, read from altered fixtures of CitrineOS ${version}`, () => {
  const read = (tables = recordedTables(version)) =>
    citrineosAdapter(fakeHasura(version, tables).transport).read()
  const plain = (transactions: { transactionId: string }[]) =>
    transactions.find((t) => t.transactionId === '1')

  it('reads a renamed Station and a changed meter on its Transactions', async () => {
    const tables = recordedTables(version)
    const station = tables.ChargingStations.find((row) => row.id === 2)
    if (station) Object.assign(station, { ocppConnectionName: 'HOF-1' })

    const { transactions } = await read(tables)

    expect(plain(transactions)).toMatchObject({ stationName: 'HOF-1' })
  })

  it('reads changed Location data on its Transactions', async () => {
    const tables = recordedTables(version)
    Object.assign(tables.Locations[0] ?? {}, {
      name: 'Neuer Hof',
      address: 'Neue Straße 2',
      postalCode: '54321',
      city: 'Neustadt',
      country: 'AT',
    })

    const { transactions } = await read(tables)

    expect(plain(transactions)).toMatchObject({
      location: {
        name: 'Neuer Hof',
        street: 'Neue Straße 2',
        postalCode: '54321',
        city: 'Neustadt',
        country: 'AT',
      },
    })
  })

  it('reads the changed times, readings, total, stop reason and Authorization of a Transaction', async () => {
    const tables = recordedTables(version)
    const row = tables.Transactions.find((t) => t.transactionId === '1')
    Object.assign(row ?? {}, {
      authorizationId: 2,
      startTime: '2027-01-05T10:00:00+00:00',
      endTime: '2027-01-05T12:00:00+00:00',
      totalKwh: 8,
      stoppedReason: 'Remote',
      StartTransaction: { meterStart: 1_500_100 },
      StopTransaction: { meterStop: 1_508_100, idTokenValue: null },
    })

    const { transactions } = await read(tables)

    expect(plain(transactions)).toMatchObject({
      citrineosAuthorizationId: 2,
      startedAt: new Date('2027-01-05T10:00:00Z'),
      endedAt: new Date('2027-01-05T12:00:00Z'),
      meterStartWh: 1_500_100,
      meterStopWh: 1_508_100,
      totalKwh: 8,
      stopReason: 'Remote',
    })
  })

  it('no longer reads a Transaction that has gone from CitrineOS', async () => {
    const tables = recordedTables(version)
    tables.Transactions = tables.Transactions.filter((t) => t.transactionId !== '1')

    const { transactions } = await read(tables)

    expect(plain(transactions)).toBeUndefined()
  })
})

describe(`the schema check against the introspection fixture of CitrineOS ${version}`, () => {
  const missing = (introspection = recordedIntrospection(version)) =>
    citrineosAdapter(
      fakeHasura(version, recordedTables(version), introspection).transport,
    ).missingFromSchema()

  it('finds everything the adapter reads in the recorded schema', async () => {
    expect(await missing()).toEqual([])
  })

  it.each([
    ['Transactions', 'stoppedReason', 'Transactions.stoppedReason'],
    ['Transactions', 'isActive', 'Transactions.isActive'],
    ['StopTransactions', 'idTokenValue', 'Transactions.StopTransaction.idTokenValue'],
    ['Transactions', 'StartTransaction', 'Transactions.StartTransaction'],
    ['Locations', 'postalCode', 'Locations.postalCode'],
    ['query_root', 'Authorizations', 'Authorizations'],
    ['query_root', 'OCPPMessages', 'OCPPMessages'],
    ['OCPPMessages', 'payload', 'OCPPMessages.payload'],
    ['OCPPMessages', 'origin', 'OCPPMessages.origin'],
    ['Transactions', 'MeterValues', 'Transactions.MeterValues'],
    ['MeterValues', 'sampledValue', 'Transactions.MeterValues.sampledValue'],
  ])('names what is missing when %s has lost %s', async (type, field, expected) => {
    expect(await missing(withoutField(recordedIntrospection(version), type, field))).toEqual([
      expected,
    ])
  })

  it('names everything that is missing, not only the first', async () => {
    const schema = withoutField(
      withoutField(recordedIntrospection(version), 'ChargingStations', 'protocol'),
      'Authorizations',
      'additionalInfo',
    )

    expect(await missing(schema)).toEqual([
      'Authorizations.additionalInfo',
      'ChargingStations.protocol',
    ])
  })

  it('checks what the snapshot query selects: a schema without such a field refuses that query', async () => {
    const hasura = fakeHasura(
      version,
      recordedTables(version),
      withoutField(recordedIntrospection(version), 'Transactions', 'totalKwh'),
    )
    const adapter = citrineosAdapter(hasura.transport)

    expect(await adapter.missingFromSchema()).toEqual(['Transactions.totalKwh'])
    await expect(adapter.read()).rejects.toThrow(/totalKwh/)
  })
})

describe('the adapter only reads', () => {
  const folder = import.meta.dirname
  const sources = readdirSync(folder)
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
    .map((file) => ({ file, text: readFileSync(path.join(folder, file), 'utf8') }))

  it('holds GraphQL queries only: no mutation and no subscription', () => {
    const documents = Object.values(citrineosQueries)
    expect(documents).not.toHaveLength(0)
    for (const document of documents) {
      for (const definition of parse(document).definitions) {
        expect(definition.kind).toBe(Kind.OPERATION_DEFINITION)
        expect((definition as { operation?: string }).operation).toBe('query')
      }
    }
  })

  it('does not contain the word mutation or subscription anywhere in its sources', () => {
    expect(sources).not.toHaveLength(0)
    for (const { file, text } of sources) {
      expect(text, file).not.toMatch(/mutation|subscription/i)
    }
  })

  it('sends nothing but its declared queries', async () => {
    const hasura = fakeHasura(version)

    await citrineosAdapter(hasura.transport).read()

    expect(hasura.queries).not.toHaveLength(0)
    for (const query of hasura.queries) expect(Object.values(citrineosQueries)).toContain(query)
  })

  it('is the only place of the server that knows where CitrineOS is', () => {
    const server = path.join(folder, '..')
    const mentioning = readdirSync(server, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
      .filter((file) => readFileSync(path.join(server, file), 'utf8').includes('hasuraUrl'))

    // The configuration names the address; only the adapter uses it.
    expect(mentioning.sort()).toEqual(['citrineos/adapter.ts', 'config.ts'])
  })
})

describe('the adapter at Hasura', () => {
  it("asks with a token of the service's own client, fetched by the client-credentials grant", async () => {
    const provider = await startFakeOidcProvider()
    const received: { authorization: string | undefined; body: string }[] = []
    const hasura = createServer((request, response) => {
      let body = ''
      request.on('data', (chunk) => {
        body += chunk
      })
      request.on('end', () => {
        received.push({ authorization: request.headers.authorization, body })
        response.setHeader('content-type', 'application/json')
        response.end(JSON.stringify({ data: { answered: true } }))
      })
    })
    await new Promise<void>((resolve) => hasura.listen(0, '127.0.0.1', resolve))
    const hasuraUrl = `http://127.0.0.1:${(hasura.address() as AddressInfo).port}/v1/graphql`

    try {
      const transport = hasuraTransport({
        hasuraUrl,
        issuerUrl: provider.issuer,
        clientId: provider.client.id,
        clientSecret: provider.client.secret,
      })
      const first = await transport('{ first }')
      await transport('{ second }')

      expect(first).toEqual({ data: { answered: true } })
      expect(provider.serviceTokens).toHaveLength(1) // the token is reused while it is valid
      expect(received.map((r) => r.authorization)).toEqual([
        `Bearer ${provider.serviceTokens[0]}`,
        `Bearer ${provider.serviceTokens[0]}`,
      ])
      expect(JSON.parse(received[0]?.body ?? '')).toEqual({ query: '{ first }' })
    } finally {
      hasura.close()
      await provider.stop()
    }
  })

  it('fails when Hasura does not answer with success', async () => {
    const provider = await startFakeOidcProvider()
    const hasura = createServer((_request, response) => {
      response.statusCode = 503
      response.end('down')
    })
    await new Promise<void>((resolve) => hasura.listen(0, '127.0.0.1', resolve))

    try {
      const transport = hasuraTransport({
        hasuraUrl: `http://127.0.0.1:${(hasura.address() as AddressInfo).port}/v1/graphql`,
        issuerUrl: provider.issuer,
        clientId: provider.client.id,
        clientSecret: provider.client.secret,
      })

      await expect(transport('{ first }')).rejects.toThrow(/503/)
    } finally {
      hasura.close()
      await provider.stop()
    }
  })
})
