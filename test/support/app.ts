import { inject } from 'vitest'
import { buildApp } from '../../src/server/app.ts'
import type { CitrineosReader } from '../../src/server/citrineos/adapter.ts'
import type { Config } from '../../src/server/config.ts'
import { openDatabase } from '../../src/server/db/client.ts'
import type { Mailer } from '../../src/server/delivery/mailer.ts'
import type { Jurisdiction } from '../../src/server/jurisdiction/jurisdiction.ts'
import { openBrowser } from './browser.ts'
import { type FakeOidcProvider, startFakeOidcProvider } from './fake-oidc-provider.ts'
import { createEmptyDatabase } from './postgres.ts'

export const publicUrl = 'https://billing.example.test'
export const accessClaim = { name: 'groups', value: 'billing-users' }

/**
 * The application as it runs in production, on a migrated database of its
 * own, logging in through a fake OIDC provider, with a clock the test moves.
 */
export async function startTestApp(
  options: {
    providerLogoutEndpoint?: boolean
    /** Stands in for CitrineOS; without one a sync fails. */
    citrineos?: CitrineosReader
    startAt?: Date
    /** Runs the background poll, as production does. */
    poll?: boolean
    /** Stands in for the Jurisdiction the configuration names: the fictional one. */
    jurisdiction?: Jurisdiction
    /** Hands emails to a mail server; without one the instance is download-only. */
    mailer?: Mailer
  } = {},
) {
  const provider = await startFakeOidcProvider({ logoutEndpoint: options.providerLogoutEndpoint })
  const database = await openDatabase(await createEmptyDatabase(inject('postgresUrl')))
  await database.migrate()

  let now = options.startAt ?? new Date('2027-03-01T08:00:00Z')
  const app = await buildApp({
    config: testConfig(provider),
    db: database.db,
    citrineos: options.citrineos ?? {
      missingFromSchema: () => Promise.reject(new Error('this test has no CitrineOS')),
      read: () => Promise.reject(new Error('this test has no CitrineOS')),
    },
    now: () => now,
    poll: options.poll,
    jurisdiction: options.jurisdiction,
    mailer: options.mailer,
  })

  return {
    app,
    provider,
    database,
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

export const timeZone = 'Europe/Berlin'

export function testConfig(provider: FakeOidcProvider): Config {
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
    timeZone,
    jurisdiction: 'DE',
    smtp: undefined,
  }
}
