import { readdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { Kind, parse } from 'graphql'
import { describe, expect, it } from 'vitest'
import { loadCitrineosFixture } from '../../../test/support/citrineos-fixtures.ts'
import { fakeHasura, recordedTables } from '../../../test/support/fake-hasura.ts'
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
      meterSerialNumber: 'SIM-METER-16-0001',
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

  it('reads a Transaction without an Authorization as one', async () => {
    const { transactions } = await read()

    expect(
      transactions.find((t) => t.transactionId === '3f1c2a50-0000-4000-8000-000000000002'),
    ).toMatchObject({ citrineosAuthorizationId: null, stationName: 'SIM-201' })
  })

  it('leaves the readings of an OCPP 2.0.1 Transaction undetermined', async () => {
    const { transactions } = await read()

    expect(
      transactions.find((t) => t.transactionId === '3f1c2a50-0000-4000-8000-000000000001'),
    ).toMatchObject({ meterStartWh: null, meterStopWh: null, totalKwh: 11.5 })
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

  it('reads the Stations with name, protocol and meter serial number', async () => {
    const { stations } = await read()

    expect(stations).toEqual([
      {
        citrineosId: 2,
        name: 'SIM-16',
        protocol: 'ocpp1.6',
        meterSerialNumber: 'SIM-METER-16-0001',
      },
      { citrineosId: 3, name: 'SIM-201', protocol: 'ocpp2.0.1', meterSerialNumber: null },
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
