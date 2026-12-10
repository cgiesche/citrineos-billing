import { inject } from 'vitest'
import { buildApp } from '../../src/server/app.ts'
import type { Config } from '../../src/server/config.ts'
import { openDatabase } from '../../src/server/db/client.ts'
import { openBrowser } from './browser.ts'
import { type FakeOidcProvider, startFakeOidcProvider } from './fake-oidc-provider.ts'
import { createEmptyDatabase } from './postgres.ts'

export const publicUrl = 'https://billing.example.test'
export const accessClaim = { name: 'groups', value: 'billing-users' }

/**
 * The application as it runs in production, on a migrated database of its
 * own, logging in through a fake OIDC provider, with a clock the test moves.
 */
export async function startTestApp(options: { providerLogoutEndpoint?: boolean } = {}) {
  const provider = await startFakeOidcProvider({ logoutEndpoint: options.providerLogoutEndpoint })
  const database = await openDatabase(await createEmptyDatabase(inject('postgresUrl')))
  await database.migrate()

  let now = new Date('2027-03-01T08:00:00Z')
  const app = await buildApp({
    config: testConfig(provider),
    db: database.db,
    now: () => now,
  })

  return {
    app,
    provider,
    openBrowser: () => openBrowser(app, publicUrl),
    advanceClock(milliseconds: number) {
      now = new Date(now.getTime() + milliseconds)
    },
    async stop() {
      await app.close()
      await database.close()
      await provider.stop()
    },
  }
}

export type TestApp = Awaited<ReturnType<typeof startTestApp>>

function testConfig(provider: FakeOidcProvider): Config {
  return {
    port: 0,
    logLevel: 'silent',
    databaseUrl: 'unused: the test hands over an open database',
    publicUrl,
    oidc: {
      issuerUrl: provider.issuer,
      clientId: provider.client.id,
      clientSecret: provider.client.secret,
    },
    accessClaim,
    citrineos: {
      hasuraUrl: 'http://hasura.example.test/v1/graphql',
      clientId: 'billing-service',
      clientSecret: 'unused',
    },
    pollIntervalMinutes: 60,
    timeZone: 'Europe/Berlin',
    jurisdiction: 'DE',
    smtp: undefined,
  }
}
