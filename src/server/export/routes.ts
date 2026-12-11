import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { SessionUser } from '../auth/sessions.ts'
import { isDay } from '../billing/rules.ts'
import type { BookkeepingExport } from './bookkeeping-export.ts'
import type { CustomerDataExport } from './customer-data-export.ts'

type Options = {
  bookkeepingExport: BookkeepingExport
  userOf: (request: FastifyRequest) => Promise<SessionUser | undefined>
}

const day = z.string().refine(isDay)
/** The span of an export: any from-day and to-day, both included. */
const span = z.object({ from: day, to: day }).refine(({ from, to }) => from <= to)

/**
 * The Bookkeeping Export, served as a download to a browser with a session.
 * It is built for each request and never stored; asking for it records
 * nothing, not even who asked.
 */
export function registerBookkeepingExport(
  app: FastifyInstance,
  { bookkeepingExport, userOf }: Options,
) {
  app.get('/files/bookkeeping-export.zip', async (request, reply) => {
    if (!(await userOf(request))) return reply.code(401).send({ error: 'Unauthorized' })
    const asked = span.safeParse(request.query)
    if (!asked.success) return reply.code(400).send({ error: 'Bad Request' })
    const { fileName, zip } = await bookkeepingExport.create(asked.data)
    return reply
      .header('content-type', 'application/zip')
      .header('content-disposition', `attachment; filename="${fileName}"`)
      .header('cache-control', 'private, no-store')
      .send(zip)
  })
}

/**
 * The per-Customer data export, served as a download to a browser with a
 * session. It is built for each request and never stored; asking for it
 * records nothing, not even who asked.
 */
export function registerCustomerDataExport(
  app: FastifyInstance,
  {
    customerDataExport,
    userOf,
  }: { customerDataExport: CustomerDataExport; userOf: Options['userOf'] },
) {
  app.get('/files/customers/:id/customer-data.zip', async (request, reply) => {
    if (!(await userOf(request))) return reply.code(401).send({ error: 'Unauthorized' })
    const id = z.uuid().safeParse((request.params as { id?: string }).id)
    const created = id.success ? await customerDataExport.create(id.data) : undefined
    if (!created) return reply.code(404).send({ error: 'Not Found' })
    return reply
      .header('content-type', 'application/zip')
      .header('content-disposition', `attachment; filename="${created.fileName}"`)
      .header('cache-control', 'private, no-store')
      .send(created.zip)
  })
}
