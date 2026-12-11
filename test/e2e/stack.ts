import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { test as base } from '@playwright/test'
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql'
import { buildApp } from '../../src/server/app.ts'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { loadConfig } from '../../src/server/config.ts'
import { openDatabase } from '../../src/server/db/client.ts'
import { fakeHasura } from '../support/fake-hasura.ts'
import { type FakeOidcProvider, startFakeOidcProvider } from '../support/fake-oidc-provider.ts'
import { type FakeSmtpServer, startFakeSmtpServer } from '../support/fake-smtp.ts'
import { createEmptyDatabase } from '../support/postgres.ts'

const builtWebUi = fileURLToPath(new URL('../../dist/web', import.meta.url))

export const accessClaim = { name: 'groups', value: 'billing-users' }

/** A port nothing listens on: the public URL must be known before the application is built. */
async function freePort(): Promise<number> {
  const server = createServer()
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as { port: number }
  await new Promise((resolve) => server.close(resolve))
  return port
}

/**
 * The built application as it runs in production, listening on a local port:
 * a real Postgres with an empty migrated database, the fake OIDC provider,
 * a fake mail server on a local port, and the adapter reading the recorded
 * fixtures of CitrineOS 2.1.0.
 */
async function startStack(postgresUrl: string) {
  if (!existsSync(builtWebUi)) {
    throw new Error('the web UI is not built: run `pnpm build`, or the suite with `pnpm test:e2e`')
  }
  const provider = await startFakeOidcProvider()
  const smtp = await startFakeSmtpServer()
  const port = await freePort()
  const url = `http://127.0.0.1:${port}`
  const result = loadConfig({
    PORT: String(port),
    LOG_LEVEL: 'silent',
    DATABASE_URL: await createEmptyDatabase(postgresUrl),
    PUBLIC_URL: url,
    OIDC_ISSUER_URL: provider.issuer,
    OIDC_CLIENT_ID: provider.client.id,
    OIDC_CLIENT_SECRET: provider.client.secret,
    ACCESS_CLAIM_NAME: accessClaim.name,
    ACCESS_CLAIM_VALUE: accessClaim.value,
    CITRINEOS_HASURA_URL: 'http://hasura.example.test/v1/graphql',
    CITRINEOS_CLIENT_ID: 'billing-service',
    CITRINEOS_CLIENT_SECRET: 'unused',
    TIME_ZONE: 'Europe/Berlin',
    JURISDICTION: 'DE',
    SMTP_HOST: smtp.host,
    SMTP_PORT: String(smtp.port),
    SMTP_FROM: 'billing@example.test',
  })
  if (!result.ok) throw new Error(result.errors.join('\n'))

  const database = await openDatabase(result.config.databaseUrl)
  await database.migrate()
  // The clock of the application: the real one, moved ahead by what a test asked for.
  let ahead = 0
  const app = await buildApp({
    config: result.config,
    db: database.db,
    now: () => new Date(Date.now() + ahead),
    citrineos: citrineosAdapter(fakeHasura('2.1.0').transport),
    webRoot: builtWebUi,
  })
  await app.listen({ host: '127.0.0.1', port })

  return {
    url,
    provider,
    smtp,
    advanceClock(milliseconds: number) {
      ahead += milliseconds
    },
    async stop() {
      await app.close()
      await database.close()
      await provider.stop()
      await smtp.stop()
    },
  }
}

export type Stack = {
  url: string
  provider: FakeOidcProvider
  smtp: FakeSmtpServer
  /** Moves the clock of the application ahead; sessions run out like everything else. */
  advanceClock: (milliseconds: number) => void
}

/**
 * `test` with an application of its own per test, so that no test sees what
 * another did; the Postgres container is shared by the tests of a worker.
 */
export const test = base.extend<{ stack: Stack }, { postgres: StartedPostgreSqlContainer }>({
  postgres: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the fixtures a fixture needs from this pattern
    async ({}, use) => {
      const container = await new PostgreSqlContainer('postgres:18-alpine').start()
      await use(container)
      await container.stop()
    },
    { scope: 'worker', timeout: 120_000 },
  ],
  stack: async ({ postgres }, use) => {
    const stack = await startStack(postgres.getConnectionUri())
    await use(stack)
    await stack.stop()
  },
  baseURL: async ({ stack }, use) => use(stack.url),
})

export { expect } from '@playwright/test'
