import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import cookie from '@fastify/cookie'
import fastifyStatic from '@fastify/static'
import { type FastifyTRPCPluginOptions, fastifyTRPCPlugin } from '@trpc/server/adapters/fastify'
import { sql } from 'drizzle-orm'
import fastify, { type FastifyBaseLogger } from 'fastify'
import { type AppRouter, appRouter } from './api/router.ts'
import type { Context } from './api/trpc.ts'
import { registerLogin, sessionUserOf } from './auth/login.ts'
import { sessionStore } from './auth/sessions.ts'
import type { CitrineosReader } from './citrineos/adapter.ts'
import type { Config } from './config.ts'
import type { Database } from './db/client.ts'
import { deliveriesOf } from './delivery/deliveries.ts'
import { type Mailer, smtpMailer } from './delivery/mailer.ts'
import { registerDocumentFiles } from './documents/routes.ts'
import { bookkeepingExport } from './export/bookkeeping-export.ts'
import { customerDataExport } from './export/customer-data-export.ts'
import { registerBookkeepingExport, registerCustomerDataExport } from './export/routes.ts'
import { invoicing } from './invoicing/invoices.ts'
import { jurisdictions } from './jurisdiction/index.ts'
import type { Jurisdiction } from './jurisdiction/jurisdiction.ts'
import { chargingReceiptsOf } from './receipts/charging-receipts.ts'
import { startPoll } from './sync/poll.ts'
import { syncOperation } from './sync/sync.ts'

const builtWebUi = fileURLToPath(new URL('../../dist/web', import.meta.url))

export type AppOptions = {
  config: Config
  db: Database
  /** Reads CitrineOS for the sync. */
  citrineos: CitrineosReader
  /**
   * Stands in for the Jurisdiction the configuration names. Only the test
   * suite passes one: the product ships no other way to choose.
   */
  jurisdiction?: Jurisdiction
  /** Runs the background poll: a sync at startup and at every configured interval. */
  poll?: boolean
  /**
   * Stands in for the mail server of the configuration. Absent: the SMTP
   * settings decide, and without them the instance is download-only.
   */
  mailer?: Mailer
  /** Absent: nothing is logged. */
  logger?: FastifyBaseLogger
  now?: () => Date
  /** Folder of the built web UI; when it does not exist only the API is served. */
  webRoot?: string
}

/** The one process: API, login and the built web UI behind one Fastify instance. */
export async function buildApp(options: AppOptions) {
  const { config, db, citrineos, now = () => new Date(), webRoot = builtWebUi } = options
  const jurisdiction = options.jurisdiction ?? jurisdictions[config.jurisdiction]
  const app = fastify({
    ...(options.logger ? { loggerInstance: options.logger } : {}),
    // The web UI asks for everything a page shows in one request, whose path
    // names each procedure: longer than the 100 characters a parameter may have by default.
    routerOptions: { maxParamLength: 5000 },
  })
  const mailer = options.mailer ?? (config.smtp ? smtpMailer(config.smtp) : undefined)
  const sessions = sessionStore(db, now)
  const sync = syncOperation(db, citrineos, now, config.timeZone)

  // For the Compose healthcheck: needs no session and says only whether the
  // process answers and reaches its database. Not logged per request.
  app.get('/health', { logLevel: 'warn' }, async (request, reply) => {
    reply.header('cache-control', 'no-store')
    try {
      await db.execute(sql`select 1`)
      return { status: 'ok' }
    } catch (error) {
      request.log.warn({ err: error }, 'health check: the database is unreachable')
      return reply.code(503).send({ status: 'unavailable' })
    }
  })

  await app.register(cookie)
  registerLogin(app, { config, db, sessions, now })
  registerDocumentFiles(app, {
    invoicing: invoicing(db, { timeZone: config.timeZone, now, jurisdiction }),
    chargingReceipts: chargingReceiptsOf(db, { timeZone: config.timeZone, now, jurisdiction }),
    deliveries: deliveriesOf(db, { now, jurisdiction, mailer }),
    jurisdiction,
    userOf: async (request) => sessionUserOf(sessions, request),
  })
  registerBookkeepingExport(app, {
    bookkeepingExport: bookkeepingExport(db, { now }),
    userOf: async (request) => sessionUserOf(sessions, request),
  })
  registerCustomerDataExport(app, {
    customerDataExport: customerDataExport(db, { now, timeZone: config.timeZone, jurisdiction }),
    userOf: async (request) => sessionUserOf(sessions, request),
  })

  await app.register(fastifyTRPCPlugin, {
    prefix: '/trpc',
    trpcOptions: {
      router: appRouter,
      createContext: async ({ req }): Promise<Context> => ({
        user: await sessionUserOf(sessions, req),
        db,
        sync,
        timeZone: config.timeZone,
        jurisdiction,
        now,
        mailer,
        log: req.log,
      }),
      onError({ error, path }) {
        if (error.code === 'INTERNAL_SERVER_ERROR') app.log.error({ err: error, path }, 'API error')
      },
    } satisfies FastifyTRPCPluginOptions<AppRouter>['trpcOptions'],
  })

  if (options.poll) {
    const stopPoll = startPoll({
      run: sync.run,
      intervalMinutes: config.pollIntervalMinutes,
      log: app.log,
    })
    app.addHook('onClose', async () => stopPoll())
  }

  if (existsSync(webRoot)) {
    await app.register(fastifyStatic, { root: webRoot, wildcard: false })
    // The web UI routes in the browser: every other page address gets the app.
    app.setNotFoundHandler((request, reply) => {
      const isPage =
        request.method === 'GET' && !/^\/(trpc|auth|files|assets|health)(\/|$)/.test(request.url)
      if (!isPage) return reply.code(404).send({ error: 'Not Found' })
      return reply
        .header('cache-control', 'no-cache')
        .sendFile('index.html', { cacheControl: false })
    })
  } else {
    app.log.warn({ webRoot }, 'web UI is not built; serving the API only')
  }

  return app
}
