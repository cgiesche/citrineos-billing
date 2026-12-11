import { TRPCError } from '@trpc/server'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { SessionUser } from '../auth/sessions.ts'
import type { Invoicing } from '../invoicing/invoices.ts'
import { germany } from '../jurisdiction/germany.ts'

type Options = {
  invoicing: Invoicing
  userOf: (request: FastifyRequest) => Promise<SessionUser | undefined>
}

/**
 * The PDFs, served as files to a browser with a session: the preview of a
 * Draft, rendered for each request and never stored, and the stored original
 * of an issued Invoice or Cancellation Invoice. Looking at either records nothing.
 */
export function registerDocumentFiles(app: FastifyInstance, { invoicing, userOf }: Options) {
  const pdf = (reply: FastifyReply, fileName: string, body: Buffer) =>
    reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `inline; filename="${fileName}"`)
      .header('cache-control', 'private, no-store')
      .send(body)

  const invoiceId = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!(await userOf(request))) {
      reply.code(401).send({ error: 'Unauthorized' })
      return undefined
    }
    const id = z.uuid().safeParse((request.params as { id?: string }).id)
    if (!id.success) reply.code(404).send({ error: 'Not Found' })
    return id.data
  }

  app.get('/files/invoices/:id/preview.pdf', async (request, reply) => {
    const id = await invoiceId(request, reply)
    if (!id) return reply
    try {
      return pdf(reply, germany.invoice.fileName(null), await invoicing.previewPdf(id))
    } catch (error) {
      // Not there, or no Draft any more.
      if (error instanceof TRPCError) return reply.code(404).send({ error: 'Not Found' })
      throw error
    }
  })

  app.get('/files/invoices/:id/invoice.pdf', async (request, reply) => {
    const id = await invoiceId(request, reply)
    if (!id) return reply
    const stored = await invoicing.storedPdf(id)
    if (!stored) return reply.code(404).send({ error: 'Not Found' })
    const fileName =
      stored.kind === 'cancellationInvoice'
        ? germany.cancellationInvoice.fileName(stored.number)
        : germany.invoice.fileName(stored.number)
    return pdf(reply, fileName, stored.pdf)
  })
}
