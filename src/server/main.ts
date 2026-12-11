import { buildApp } from './app.ts'
import { citrineosAdapter, hasuraTransport } from './citrineos/adapter.ts'
import { loadConfig } from './config.ts'
import { openDatabase } from './db/client.ts'
import { refusalToStart } from './instance.ts'
import { createLogger } from './logger.ts'

// Logs are structured JSON on stdout, from the first line on.
const result = loadConfig(process.env)
if (!result.ok) {
  const logger = createLogger()
  for (const error of result.errors) logger.fatal({ configuration: true }, error)
  logger.fatal(`Not starting: ${result.errors.length} configuration error(s).`)
  process.exit(1)
}
const { config } = result

const logger = createLogger(config.logLevel)

try {
  const database = await openDatabase(config.databaseUrl)
  await database.migrate()
  logger.info('database migrations applied')

  const refusal = await refusalToStart(database.db, config)
  if (refusal) {
    logger.fatal({ configuration: true }, refusal)
    process.exit(1)
  }

  const citrineos = citrineosAdapter(
    hasuraTransport({ ...config.citrineos, issuerUrl: config.oidc.issuerUrl }),
  )
  const app = await buildApp({ config, db: database.db, citrineos, logger, poll: true })
  await app.listen({ host: '0.0.0.0', port: config.port })

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, async () => {
      logger.info({ signal }, 'shutting down')
      await app.close()
      await database.close()
      process.exit(0)
    })
  }
} catch (error) {
  logger.fatal({ err: error }, 'startup failed')
  process.exit(1)
}
