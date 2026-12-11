import { randomUUID } from 'node:crypto'
import { createTransport } from 'nodemailer'
import type { SmtpConfig } from '../config.ts'

export type MailMessage = {
  /** The display name of the From address: the Operator's company name. */
  fromName: string
  /** Absent: replies go to the From address. */
  replyTo?: string
  to: string[]
  bcc?: string
  subject: string
  /** Plain text: an email has no HTML part. */
  text: string
  attachment?: { fileName: string; content: Buffer }
}

/** What the mail server said at send time; nothing more is ever known. */
export type MailOutcome = {
  accepted: boolean
  /** The server's answer, or why it could not be reached. */
  response: string
  messageId: string
}

/** Hands emails to the mail server of the instance. */
export type Mailer = {
  /** The From address, which is instance configuration. */
  from: string
  /** One attempt with a timeout and no retry; a failure is an outcome, not an error. */
  send(message: MailMessage): Promise<MailOutcome>
}

/** How long the mail server may take to answer at each step of an attempt. */
const DEFAULT_TIMEOUT_MS = 30_000

/** A Mailer that speaks SMTP to the configured server. */
export function smtpMailer(smtp: SmtpConfig, timeoutMs = DEFAULT_TIMEOUT_MS): Mailer {
  const transport = createTransport({
    host: smtp.host,
    port: smtp.port,
    // Port 465 is TLS from the first byte; elsewhere STARTTLS is used where the server offers it.
    secure: smtp.port === 465,
    ...(smtp.user ? { auth: { user: smtp.user, pass: smtp.password ?? '' } } : {}),
    connectionTimeout: timeoutMs,
    greetingTimeout: timeoutMs,
    socketTimeout: timeoutMs,
    // A message is built from what it is given and nothing else.
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  const domain = smtp.from.slice(smtp.from.lastIndexOf('@') + 1)

  return {
    from: smtp.from,
    async send(message) {
      const messageId = `<${randomUUID()}@${domain}>`
      try {
        const info = await transport.sendMail({
          messageId,
          from: { name: message.fromName, address: smtp.from },
          replyTo: message.replyTo,
          to: message.to,
          bcc: message.bcc,
          subject: message.subject,
          text: message.text,
          attachments: message.attachment
            ? [
                {
                  filename: message.attachment.fileName,
                  content: message.attachment.content,
                  contentType: 'application/pdf',
                },
              ]
            : [],
        })
        const refused = (info.rejected as (string | { address: string })[]).map((address) =>
          typeof address === 'string' ? address : address.address,
        )
        return {
          accepted: true,
          // The server took the message, though not for every address.
          response:
            refused.length > 0
              ? `${info.response} (refused: ${refused.join(', ')})`
              : info.response,
          messageId,
        }
      } catch (error) {
        const failure = error as { response?: unknown; message?: unknown }
        const response =
          typeof failure.response === 'string' && failure.response !== ''
            ? failure.response
            : typeof failure.message === 'string' && failure.message !== ''
              ? failure.message
              : 'the mail server could not be reached'
        return { accepted: false, response, messageId }
      }
    },
  }
}
