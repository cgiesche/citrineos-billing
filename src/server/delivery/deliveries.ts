import { asc, eq, inArray } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { Language } from '../../shared/i18n/index.ts'
import { refuse } from '../api/trpc.ts'
import type { SessionUser } from '../auth/sessions.ts'
import type { Database } from '../db/client.ts'
import {
  assignments,
  chargingReceipts,
  customers,
  deliveries,
  invoices,
  operator,
  type TextPerLanguage,
  users,
} from '../db/schema.ts'
import type { Jurisdiction } from '../jurisdiction/jurisdiction.ts'
import { purgedDocument } from '../retention/stubs.ts'
import {
  type EmailedDocument,
  emailOf,
  fileNameOf,
  generatedSignature,
  notYetSent,
  signatureOf,
  testEmailOf,
} from './email.ts'
import type { Mailer } from './mailer.ts'

/**
 * An issued document by the table it lives in: an Invoice or Cancellation
 * Invoice, or a Charging Receipt.
 */
export type DocumentRef = { kind: 'invoice' | 'chargingReceipt'; id: string }

export type DeliveryView = {
  id: string
  channel: 'email' | 'download'
  at: string
  /** The name of the User, as last seen. */
  by: string
  /** Of an email: the addresses it was sent to. */
  recipients: string[] | null
  /** Of an email: the Operator's BCC address, where one was set. */
  bcc: string | null
  /** Of an email: accepted by the mail server, or failed. Never "delivered". */
  outcome: 'accepted' | 'failed' | null
  serverResponse: string | null
  messageId: string | null
}

/**
 * Why a document cannot be emailed: it is cancelled or withdrawn, or its
 * Customer is an Archived Customer (spec sections 8 and 12.1). It stays
 * downloadable.
 */
export type EmailBlock = 'cancelled' | 'withdrawn' | 'customerArchived'

export type DocumentDeliveries = {
  deliveries: DeliveryView[]
  notYetSent: boolean
  emailBlockedBy: EmailBlock | null
  /** The Customer's address as of now, which the send dialog starts with; absent where it has none. */
  customerEmail: string | null
}

export type EmailSettings = {
  /** Empty: replies go to the From address. */
  replyTo: string
  /** Empty for none. */
  bcc: string
  signatures: TextPerLanguage
}

type Options = {
  now: () => Date
  jurisdiction: Jurisdiction
  /** Absent: the instance is download-only. */
  mailer: Mailer | undefined
}

/** An issued document with what its email and its Deliveries need. */
type IssuedDocument = {
  ref: DocumentRef
  language: Language
  emailBlockedBy: EmailBlock | null
  customerName: string
  /** The Customer's address as of now: a Delivery, not document content. */
  customerEmail: string | null
  content: EmailedDocument
}

const deliveryColumn = (ref: DocumentRef) =>
  ref.kind === 'invoice' ? deliveries.invoiceId : deliveries.chargingReceiptId

/**
 * Delivery (spec section 8): handing issued documents to their Customers by
 * email or by download, and the record of every attempt.
 */
export function deliveriesOf(db: Database, { now, jurisdiction, mailer }: Options) {
  async function issuedDocument(ref: DocumentRef): Promise<IssuedDocument> {
    if (ref.kind === 'invoice') {
      const cancellation = alias(invoices, 'cancellation')
      const original = alias(invoices, 'original')
      const [row] = await db
        .select({
          state: invoices.state,
          number: invoices.number,
          language: invoices.language,
          periodFrom: invoices.periodFrom,
          periodTo: invoices.periodTo,
          totalGrossCents: invoices.totalGrossCents,
          currency: invoices.currency,
          dueOn: invoices.dueOn,
          buyer: invoices.buyer,
          cancelsInvoiceId: invoices.cancelsInvoiceId,
          cancelledBy: cancellation.id,
          originalNumber: original.number,
          originalIssuedOn: original.issuedOn,
          customerName: customers.name,
          customerEmail: customers.email,
          customerArchivedAt: customers.archivedAt,
        })
        .from(invoices)
        .innerJoin(customers, eq(customers.id, invoices.customerId))
        .leftJoin(cancellation, eq(cancellation.cancelsInvoiceId, invoices.id))
        .leftJoin(original, eq(original.id, invoices.cancelsInvoiceId))
        .where(eq(invoices.id, ref.id))
      if (!row) return refuse('notFound')
      if (row.state !== 'issued' || !row.number || !row.language) {
        return refuse('notAnIssuedInvoice')
      }
      const period = { from: row.periodFrom, to: row.periodTo }
      // A Purge may have taken the Invoice a Cancellation Invoice cancels: its stub names it.
      const cancels =
        row.originalNumber && row.originalIssuedOn
          ? { number: row.originalNumber, issuedOn: row.originalIssuedOn }
          : row.cancelsInvoiceId
            ? await purgedDocument(db, row.cancelsInvoiceId)
            : undefined
      return {
        ref,
        language: row.language,
        emailBlockedBy: row.cancelledBy
          ? 'cancelled'
          : row.customerArchivedAt
            ? 'customerArchived'
            : null,
        customerName: row.buyer?.name ?? row.customerName,
        customerEmail: row.customerEmail,
        content:
          row.cancelsInvoiceId !== null
            ? {
                type: 'cancellationInvoice',
                title: jurisdiction.cancellationInvoice.title,
                number: row.number,
                period,
                cancels: cancels ?? refuse('notFound'),
              }
            : {
                type: 'invoice',
                number: row.number,
                period,
                totalCents: row.totalGrossCents ?? 0,
                currency: row.currency ?? jurisdiction.currency,
                dueOn: row.dueOn,
              },
      }
    }
    const [row] = await db
      .select({
        state: chargingReceipts.state,
        number: chargingReceipts.number,
        language: chargingReceipts.language,
        periodFrom: chargingReceipts.periodFrom,
        periodTo: chargingReceipts.periodTo,
        recipient: chargingReceipts.recipient,
        withdrawnAt: chargingReceipts.withdrawnAt,
        customerName: customers.name,
        customerEmail: customers.email,
        customerArchivedAt: customers.archivedAt,
      })
      .from(chargingReceipts)
      .innerJoin(assignments, eq(assignments.id, chargingReceipts.assignmentId))
      .innerJoin(customers, eq(customers.id, assignments.customerId))
      .where(eq(chargingReceipts.id, ref.id))
    if (!row) return refuse('notFound')
    if (row.state !== 'issued' || !row.number || !row.language) {
      return refuse('notAnIssuedChargingReceipt')
    }
    return {
      ref,
      language: row.language,
      emailBlockedBy: row.withdrawnAt
        ? 'withdrawn'
        : row.customerArchivedAt
          ? 'customerArchived'
          : null,
      customerName: row.recipient?.name ?? row.customerName,
      customerEmail: row.customerEmail,
      content: {
        type: 'chargingReceipt',
        number: row.number,
        period: { from: row.periodFrom, to: row.periodTo },
      },
    }
  }

  /** The stored original of an issued document. */
  async function storedPdf(ref: DocumentRef): Promise<Buffer> {
    const [stored] =
      ref.kind === 'invoice'
        ? await db.select({ pdf: invoices.pdf }).from(invoices).where(eq(invoices.id, ref.id))
        : await db
            .select({ pdf: chargingReceipts.pdf })
            .from(chargingReceipts)
            .where(eq(chargingReceipts.id, ref.id))
    if (!stored?.pdf) throw new Error(`issued document ${ref.id} has no stored PDF`)
    return stored.pdf
  }

  async function deliveriesFor(ref: DocumentRef): Promise<DeliveryView[]> {
    const rows = await db
      .select({ delivery: deliveries, by: users.displayName })
      .from(deliveries)
      .innerJoin(users, eq(users.id, deliveries.attemptedBy))
      .where(eq(deliveryColumn(ref), ref.id))
      .orderBy(asc(deliveries.sequence))
    return rows.map(({ delivery, by }) => ({
      id: delivery.id,
      channel: delivery.channel,
      at: delivery.attemptedAt.toISOString(),
      by,
      recipients: delivery.recipients,
      bcc: delivery.bcc,
      outcome: delivery.outcome,
      serverResponse: delivery.serverResponse,
      messageId: delivery.messageId,
    }))
  }

  /** Which of some documents have neither an accepted email nor a download. */
  async function unsentAmong(refs: DocumentRef[]): Promise<Set<string>> {
    const unsent = new Set(refs.map((ref) => ref.id))
    for (const kind of ['invoice', 'chargingReceipt'] as const) {
      const ids = refs.filter((ref) => ref.kind === kind).map((ref) => ref.id)
      if (ids.length === 0) continue
      const column = deliveryColumn({ kind, id: '' })
      const rows = await db
        .select({ id: column, channel: deliveries.channel, outcome: deliveries.outcome })
        .from(deliveries)
        .where(inArray(column, ids))
      for (const id of ids) {
        if (!notYetSent(rows.filter((row) => row.id === id))) unsent.delete(id)
      }
    }
    return unsent
  }

  /** The Operator as the sender of an email: the company as of now and the email settings. */
  async function sender() {
    const [row] = await db.select().from(operator)
    return {
      name: row?.companyName ?? '',
      nameLine2: row?.nameLine2 ?? '',
      street: row?.street ?? '',
      postalCode: row?.postalCode ?? '',
      city: row?.city ?? '',
      country: row?.country ?? '',
      replyTo: row?.emailReplyTo ?? '',
      bcc: row?.emailBcc ?? '',
      signatures: row?.emailSignatures ?? { de: '', en: '' },
    }
  }

  type Sender = Awaited<ReturnType<typeof sender>>

  const signatureIn = (from: Sender, language: Language, mail: Mailer) =>
    signatureOf(from.signatures, language, () =>
      generatedSignature(from, jurisdiction.country, language, from.replyTo || mail.from),
    )

  /** One attempt to email a document, and its record: accepted or failed, it is a Delivery. */
  async function attempt(
    document: IssuedDocument,
    recipients: string[],
    user: SessionUser,
    mail: Mailer,
  ): Promise<DeliveryView> {
    const from = await sender()
    const email = emailOf(
      document.content,
      document.language,
      signatureIn(from, document.language, mail),
    )
    const outcome = await mail.send({
      fromName: from.name,
      replyTo: from.replyTo || undefined,
      to: recipients,
      bcc: from.bcc || undefined,
      subject: email.subject,
      text: email.text,
      attachment: { fileName: email.fileName, content: await storedPdf(document.ref) },
    })
    const [delivery] = await db
      .insert(deliveries)
      .values({
        invoiceId: document.ref.kind === 'invoice' ? document.ref.id : null,
        chargingReceiptId: document.ref.kind === 'chargingReceipt' ? document.ref.id : null,
        channel: 'email',
        attemptedAt: now(),
        attemptedBy: user.id,
        recipients,
        bcc: from.bcc || null,
        outcome: outcome.accepted ? 'accepted' : 'failed',
        serverResponse: outcome.response,
        messageId: outcome.messageId,
      })
      .returning()
    if (!delivery) throw new Error('the Delivery was not written')
    return {
      id: delivery.id,
      channel: 'email',
      at: delivery.attemptedAt.toISOString(),
      by: user.displayName,
      recipients,
      bcc: delivery.bcc,
      outcome: delivery.outcome,
      serverResponse: delivery.serverResponse,
      messageId: delivery.messageId,
    }
  }

  /**
   * What "Send all" does with some documents: those that are issued, can be
   * emailed and are not yet sent, each with the recipient, in the order of
   * their numbers. A document of a Customer without an email address has no
   * recipient: it is download-only.
   */
  async function sendable(refs: DocumentRef[]) {
    const unique = [...new Map(refs.map((ref) => [ref.id, ref])).values()]
    const unsent = await unsentAmong(unique)
    const documents: IssuedDocument[] = []
    for (const ref of unique) {
      if (!unsent.has(ref.id)) continue
      const document = await issuedDocument(ref)
      if (document.emailBlockedBy === null) documents.push(document)
    }
    return documents.sort((a, b) => a.content.number.localeCompare(b.content.number))
  }

  const candidate = (document: IssuedDocument) => ({
    kind: document.ref.kind,
    id: document.ref.id,
    type: document.content.type,
    number: document.content.number,
    customerName: document.customerName,
    /** Absent: download-only, and skipped. */
    recipient: document.customerEmail,
  })

  return {
    /** Whether the instance can send email at all, and from which address. */
    email(): { from: string } | null {
      return mailer ? { from: mailer.from } : null
    },

    /** Every Delivery of an issued document, the oldest first, and whether it can be emailed. */
    async of(ref: DocumentRef): Promise<DocumentDeliveries> {
      const document = await issuedDocument(ref)
      const all = await deliveriesFor(ref)
      return {
        deliveries: all,
        notYetSent: notYetSent(all),
        emailBlockedBy: document.emailBlockedBy,
        customerEmail: document.customerEmail,
      }
    },

    /**
     * The explicit "Download": records a download Delivery with time and User
     * and gives the stored original under the name of its language. A
     * cancelled Invoice and a withdrawn Charging Receipt stay downloadable.
     */
    async download(
      ref: DocumentRef,
      user: SessionUser,
    ): Promise<{ fileName: string; pdf: Buffer }> {
      const document = await issuedDocument(ref)
      const pdf = await storedPdf(ref)
      await db.insert(deliveries).values({
        invoiceId: ref.kind === 'invoice' ? ref.id : null,
        chargingReceiptId: ref.kind === 'chargingReceipt' ? ref.id : null,
        channel: 'download',
        attemptedAt: now(),
        attemptedBy: user.id,
      })
      return { fileName: fileNameOf(document.content, document.language), pdf }
    },

    /**
     * Emails an issued document to the given addresses: one email, one
     * attempt. The answer is the Delivery, whose outcome may be a failure.
     * Refused without SMTP settings, for a cancelled Invoice and a withdrawn
     * Charging Receipt, and for a document of an Archived Customer.
     */
    async send(ref: DocumentRef, recipients: string[], user: SessionUser): Promise<DeliveryView> {
      if (!mailer) return refuse('emailNotConfigured')
      const document = await issuedDocument(ref)
      if (document.emailBlockedBy === 'cancelled') refuse('cancelledInvoiceNotEmailed')
      if (document.emailBlockedBy === 'withdrawn') refuse('withdrawnChargingReceiptNotEmailed')
      if (document.emailBlockedBy === 'customerArchived') refuse('archivedCustomerNotEmailed')
      return attempt(document, [...new Set(recipients)], user, mailer)
    },

    /** The confirmation list of "Send all": the documents it covers with the recipient of each. */
    async sendAllList(refs: DocumentRef[]) {
      return (await sendable(refs)).map(candidate)
    },

    /**
     * "Send all": emails each covered document to its Customer's address,
     * one after another. A failure on one does not stop the rest; a document
     * without a recipient is skipped.
     */
    async sendAll(refs: DocumentRef[], user: SessionUser) {
      if (!mailer) return refuse('emailNotConfigured')
      const results: (ReturnType<typeof candidate> & {
        outcome: 'accepted' | 'failed' | 'skipped'
        serverResponse: string | null
      })[] = []
      for (const document of await sendable(refs)) {
        if (document.customerEmail === null) {
          results.push({ ...candidate(document), outcome: 'skipped', serverResponse: null })
          continue
        }
        const delivery = await attempt(document, [document.customerEmail], user, mailer)
        results.push({
          ...candidate(document),
          outcome: delivery.outcome ?? 'failed',
          serverResponse: delivery.serverResponse,
        })
      }
      return results
    },

    /** The email settings of the Operator, with the signature that is generated where none is written. */
    async settings(): Promise<EmailSettings & { generatedSignatures: TextPerLanguage | null }> {
      const from = await sender()
      const generated = (language: Language, mail: Mailer) =>
        generatedSignature(from, jurisdiction.country, language, from.replyTo || mail.from)
      return {
        replyTo: from.replyTo,
        bcc: from.bcc,
        signatures: from.signatures,
        generatedSignatures: mailer
          ? { de: generated('de', mailer), en: generated('en', mailer) }
          : null,
      }
    },

    async saveSettings(settings: EmailSettings): Promise<void> {
      const data = {
        emailReplyTo: settings.replyTo,
        emailBcc: settings.bcc,
        emailSignatures: settings.signatures,
      }
      await db.insert(operator).values(data).onConflictDoUpdate({ target: operator.id, set: data })
    },

    /**
     * "Send test email": one email to the logged-in User, as a document's
     * email would go out, without an attachment. It is no Delivery.
     */
    async sendTestEmail(
      user: SessionUser,
      language: Language,
    ): Promise<{ recipient: string; accepted: boolean; serverResponse: string }> {
      if (!mailer) return refuse('emailNotConfigured')
      if (!user.email) return refuse('userWithoutEmail')
      const from = await sender()
      const email = testEmailOf(language, signatureIn(from, language, mailer))
      const outcome = await mailer.send({
        fromName: from.name,
        replyTo: from.replyTo || undefined,
        to: [user.email],
        bcc: from.bcc || undefined,
        subject: email.subject,
        text: email.text,
      })
      return {
        recipient: user.email,
        accepted: outcome.accepted,
        serverResponse: outcome.response,
      }
    },
  }
}

export type Deliveries = ReturnType<typeof deliveriesOf>
