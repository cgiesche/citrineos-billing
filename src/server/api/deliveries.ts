import { z } from 'zod'
import { languages } from '../../shared/i18n/index.ts'
import { deliveriesOf } from '../delivery/deliveries.ts'
import { procedure, router } from './trpc.ts'

const service = procedure.use(({ ctx, next }) =>
  next({ ctx: { deliveries: deliveriesOf(ctx.db, ctx) } }),
)

/** An issued document: an Invoice or Cancellation Invoice, or a Charging Receipt. */
const document = z.object({ kind: z.enum(['invoice', 'chargingReceipt']), id: z.uuid() })
const documents = z.object({ documents: z.array(document).max(1000) })

const address = z.email().max(200)
const optionalAddress = z.union([z.literal(''), address])
/** A text of several lines; line ends are kept as typed. */
const signature = z.string().trim().max(1500)

const emailSettings = z.object({
  /** Empty: replies go to the From address. */
  replyTo: z.string().trim().pipe(optionalAddress),
  /** Empty for none. */
  bcc: z.string().trim().pipe(optionalAddress),
  signatures: z.object({ de: signature, en: signature }),
})

/**
 * Delivery (spec section 8): the Deliveries of a document, sending it by
 * email, "Send all" of the Invoicing run, and the email settings. The
 * download itself is a file, not a procedure.
 */
export const deliveriesRouter = router({
  /** Whether the instance sends email: without SMTP settings it is download-only. */
  email: service.query(({ ctx }) => ctx.deliveries.email()),

  of: service.input(document).query(({ ctx, input }) => ctx.deliveries.of(input)),

  /** One email to the addresses of this one send; the Delivery names the User. */
  send: service
    .input(document.extend({ recipients: z.array(z.string().trim().pipe(address)).min(1).max(10) }))
    .mutation(({ ctx, input }) =>
      ctx.deliveries.send({ kind: input.kind, id: input.id }, input.recipients, ctx.user),
    ),

  /** The confirmation list of "Send all" for the documents just issued. */
  sendAllList: service
    .input(documents)
    .query(({ ctx, input }) => ctx.deliveries.sendAllList(input.documents)),

  sendAll: service
    .input(documents)
    .mutation(({ ctx, input }) => ctx.deliveries.sendAll(input.documents, ctx.user)),

  settings: service.query(({ ctx }) => ctx.deliveries.settings()),

  saveSettings: service
    .input(emailSettings)
    .mutation(({ ctx, input }) => ctx.deliveries.saveSettings(input)),

  /** To the logged-in User, in the language they read the UI in. */
  sendTestEmail: service
    .input(z.object({ language: z.enum(languages) }))
    .mutation(({ ctx, input }) => ctx.deliveries.sendTestEmail(ctx.user, input.language)),
})
