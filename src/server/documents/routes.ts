import { TRPCError } from '@trpc/server'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { SessionUser } from '../auth/sessions.ts'
import type { Invoicing } from '../invoicing/invoices.ts'
import type { Jurisdiction } from '../jurisdiction/jurisdiction.ts'
import { correctionFileName, invoiceTexts } from './invoice-texts.ts'

type Options = {
  invoicing: Invoicing
  /** Names the correction document, and so its file. */
  jurisdiction: Jurisdiction
  userOf: (request: FastifyRequest) => Promise<SessionUser | undefined>
}

/**
 * The PDFs, served as files to a browser with a session: the preview of a
 * Draft, rendered for each request and never stored, and the stored original
 * of an issued Invoice or Cancellation Invoice. Looking at either records
 * nothing. A file is named in the language of its document.
 */
export function registerDocumentFiles(
  app: FastifyInstance,
  { invoicing, jurisdiction, userOf }: Options,
) {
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
      const preview = await invoicing.previewPdf(id)
      return pdf(reply, invoiceTexts[preview.language].fileName(null), preview.pdf)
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
        ? correctionFileName(jurisdiction.cancellationInvoice.title[stored.language], stored.number)
        : invoiceTexts[stored.language].fileName(stored.number)
    return pdf(reply, fileName, stored.pdf)
  })
}
