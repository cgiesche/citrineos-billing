import { describe, expect, it } from 'vitest'
import {
  citrineosAdapter,
  citrineosQueries,
  type GraphqlTransport,
} from '../../src/server/citrineos/adapter.ts'
import { cast } from './scenarios.ts'

/**
 * The adapter contract against a live CitrineOS stack instead of the
 * recorded fixtures: `pnpm test:live`, run by hand. It is skipped in
 * `pnpm test`. The stack is the test CitrineOS of the fixture capture, kept
 * running by `pnpm capture:fixtures --keep`; see `test/citrineos/README.md`.
 */
const hasuraUrl = process.env.LIVE_HASURA_URL

/** Asks as the role and tenant the billing service's token carries, like the capture does. */
function liveTransport(url: string) {
  const queries: string[] = []
  const transport: GraphqlTransport = async (query) => {
    queries.push(query)
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-hasura-admin-secret': process.env.LIVE_HASURA_ADMIN_SECRET ?? 'capture-only',
        'x-hasura-role': 'user',
        'x-hasura-tenant-id': process.env.LIVE_HASURA_TENANT_ID ?? '1',
      },
      body: JSON.stringify({ query }),
    })
    if (!response.ok) throw new Error(`Hasura answered with status ${response.status}`)
    return (await response.json()) as { data?: unknown; errors?: unknown }
  }
  return { transport, queries }
}

describe.skipIf(!hasuraUrl)('CitrineOS adapter against a live CitrineOS stack', () => {
  const live = liveTransport(hasuraUrl ?? '')
  const adapter = citrineosAdapter(live.transport)

  it('finds every table and field it reads in the live schema', async () => {
    expect(await adapter.missingFromSchema()).toEqual([])
  })

  it('reads the finished Transactions of the capture scenarios with their readings', async () => {
    const { transactions } = await adapter.read()

    expect(transactions.length).toBeGreaterThanOrEqual(3)
    expect(transactions.find((t) => t.transactionId === '1')).toMatchObject({
      rawToken: null,
      meterStartWh: 1_500_000,
      meterStopWh: 1_507_250,
      totalKwh: 7.25,
      stopReason: 'Local',
      stationName: cast.stations.ocpp16.name,
      location: { name: cast.location.name, city: cast.location.city },
    })
    for (const transaction of transactions) {
      expect(transaction.startedAt).toBeInstanceOf(Date)
      expect(transaction.endedAt).toBeInstanceOf(Date)
    }
  })

  it('reads the Authorizations and Stations of the capture scenarios', async () => {
    const { authorizations, stations } = await adapter.read()

    expect(authorizations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          tokenValue: cast.authorizations.named.idToken,
          citrineosName: cast.authorizations.named.name,
        }),
        expect.objectContaining({
          tokenValue: cast.authorizations.unnamed.idToken,
          citrineosName: null,
        }),
      ]),
    )
    expect(stations.map((station) => station.protocol).sort()).toEqual(['ocpp1.6', 'ocpp2.0.1'])
  })

  it('has sent nothing but its declared queries', () => {
    expect(live.queries).not.toHaveLength(0)
    for (const query of live.queries) expect(Object.values(citrineosQueries)).toContain(query)
  })
})
