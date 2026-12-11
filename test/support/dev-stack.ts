import { PostgreSqlContainer } from '@testcontainers/postgresql'
import { buildApp } from '../../src/server/app.ts'
import { citrineosAdapter } from '../../src/server/citrineos/adapter.ts'
import { loadConfig } from '../../src/server/config.ts'
import { openDatabase } from '../../src/server/db/client.ts'
import { createLogger } from '../../src/server/logger.ts'
import { fakeHasura } from './fake-hasura.ts'
import { startFakeOidcProvider } from './fake-oidc-provider.ts'

/**
 * `pnpm dev:stack`: the application on a throwaway Postgres with the fake
 * OIDC provider, for trying the UI without a real provider. Every login is
 * answered at once for one fictional account; `NO_ACCESS=1` takes its access
 * claim away. A sync copies the recorded fixtures of CitrineOS 2.1.0, and the
 * background poll runs as in production.
 */
const port = Number(process.env.PORT ?? 3000)
const postgres = await new PostgreSqlContainer('postgres:18-alpine').start()
const provider = await startFakeOidcProvider()
provider.signInAs({
  subject: 'dev-user',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: process.env.NO_ACCESS ? {} : { groups: ['billing-users'] },
})

const result = loadConfig({
  PORT: String(port),
  DATABASE_URL: postgres.getConnectionUri(),
  // With the Vite dev server in front (`pnpm dev:web`), set PUBLIC_URL to its address.
  PUBLIC_URL: process.env.PUBLIC_URL ?? `http://localhost:${port}`,
  OIDC_ISSUER_URL: provider.issuer,
  OIDC_CLIENT_ID: provider.client.id,
  OIDC_CLIENT_SECRET: provider.client.secret,
  ACCESS_CLAIM_NAME: 'groups',
  ACCESS_CLAIM_VALUE: 'billing-users',
  CITRINEOS_HASURA_URL: 'http://hasura.example.test/v1/graphql',
  CITRINEOS_CLIENT_ID: 'billing-service',
  CITRINEOS_CLIENT_SECRET: 'unused',
  TIME_ZONE: 'Europe/Berlin',
  JURISDICTION: 'DE',
})
if (!result.ok) throw new Error(result.errors.join('\n'))

const database = await openDatabase(result.config.databaseUrl)
await database.migrate()
const app = await buildApp({
  config: result.config,
  db: database.db,
  citrineos: citrineosAdapter(fakeHasura('2.1.0').transport),
  logger: createLogger(),
  poll: true,
})
await app.listen({ host: '127.0.0.1', port })

process.once('SIGINT', async () => {
  await app.close()
  await database.close()
  await provider.stop()
  await postgres.stop()
  process.exit(0)
})
