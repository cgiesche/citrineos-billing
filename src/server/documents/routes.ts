import { TRPCError } from '@trpc/server'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { SessionUser } from '../auth/sessions.ts'
import type { Deliveries, DocumentRef } from '../delivery/deliveries.ts'
import type { Invoicing } from '../invoicing/invoices.ts'
import type { Jurisdiction } from '../jurisdiction/jurisdiction.ts'
import type { ChargingReceipts } from '../receipts/charging-receipts.ts'
import { chargingReceiptTexts } from './charging-receipt-texts.ts'
import { correctionFileName, invoiceTexts } from './invoice-texts.ts'

type Options = {
  invoicing: Invoicing
  chargingReceipts: ChargingReceipts
  deliveries: Deliveries
  /** Names the correction document, and so its file. */
  jurisdiction: Jurisdiction
  userOf: (request: FastifyRequest) => Promise<SessionUser | undefined>
}

/**
 * The PDFs, served as files to a browser with a session: the preview of a
 * Draft, rendered for each request and never stored, and the stored original
 * of an issued Invoice, Cancellation Invoice or Charging Receipt. Looking at
 * either records nothing. A file is named in the language of its document.
 *
 * The explicit "Download" is the address of a stored original with
 * `?download`: it hands the same file over to be saved, and records a
 * download Delivery that names the User.
 */
export function registerDocumentFiles(
  app: FastifyInstance,
  { invoicing, chargingReceipts, deliveries, jurisdiction, userOf }: Options,
) {
  const pdf = (reply: FastifyReply, fileName: string, body: Buffer) =>
    reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', `inline; filename="${fileName}"`)
      .header('cache-control', 'private, no-store')
      .send(body)

  /** Answers the explicit "Download" of a stored original; nothing where the request is not one. */
  const download = async (request: FastifyRequest, reply: FastifyReply, ref: DocumentRef) => {
    if ((request.query as { download?: string }).download === undefined) return undefined
    const user = await userOf(request)
    if (!user) return reply.code(401).send({ error: 'Unauthorized' })
    try {
      const { fileName, pdf } = await deliveries.download(ref, user)
      return reply
        .header('content-type', 'application/pdf')
        .header('content-disposition', `attachment; filename="${fileName}"`)
        .header('cache-control', 'private, no-store')
        .send(pdf)
    } catch (error) {
      // Not there, or not issued.
      if (error instanceof TRPCError) return reply.code(404).send({ error: 'Not Found' })
      throw error
    }
  }

  const documentId = async (request: FastifyRequest, reply: FastifyReply) => {
    if (!(await userOf(request))) {
      reply.code(401).send({ error: 'Unauthorized' })
      return undefined
    }
    const id = z.uuid().safeParse((request.params as { id?: string }).id)
    if (!id.success) reply.code(404).send({ error: 'Not Found' })
    return id.data
  }

  app.get('/files/invoices/:id/preview.pdf', async (request, reply) => {
    const id = await documentId(request, reply)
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
    const id = await documentId(request, reply)
    if (!id) return reply
    if (await download(request, reply, { kind: 'invoice', id })) return reply
    const stored = await invoicing.storedPdf(id)
    if (!stored) return reply.code(404).send({ error: 'Not Found' })
    const fileName =
      stored.kind === 'cancellationInvoice'
        ? correctionFileName(jurisdiction.cancellationInvoice.title[stored.language], stored.number)
        : invoiceTexts[stored.language].fileName(stored.number)
    return pdf(reply, fileName, stored.pdf)
  })

  app.get('/files/charging-receipts/:id/preview.pdf', async (request, reply) => {
    const id = await documentId(request, reply)
    if (!id) return reply
    try {
      const preview = await chargingReceipts.previewPdf(id)
      return pdf(reply, chargingReceiptTexts[preview.language].fileName(null), preview.pdf)
    } catch (error) {
      // Not there, or no Draft any more.
      if (error instanceof TRPCError) return reply.code(404).send({ error: 'Not Found' })
      throw error
    }
  })

  app.get('/files/charging-receipts/:id/charging-receipt.pdf', async (request, reply) => {
    const id = await documentId(request, reply)
    if (!id) return reply
    if (await download(request, reply, { kind: 'chargingReceipt', id })) return reply
    const stored = await chargingReceipts.storedPdf(id)
    if (!stored) return reply.code(404).send({ error: 'Not Found' })
    return pdf(reply, chargingReceiptTexts[stored.language].fileName(stored.number), stored.pdf)
  })
}
