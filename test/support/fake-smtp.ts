import { createServer, type Socket } from 'node:net'

/** One part of a received message, its body decoded. */
type Part = { headers: Record<string, string>; body: Buffer }

/** A message the fake mail server took, as the recipient's mail program would show it. */
export type ReceivedMail = {
  /** The envelope: where the server was told to deliver, BCC addresses included. */
  envelope: { from: string; to: string[] }
  /** The headers of the message by lower-case name, unfolded. */
  headers: Record<string, string>
  /** The text parts that are not attachments, by content type. */
  bodies: { contentType: string; text: string }[]
  attachments: { fileName: string; contentType: string; content: Buffer }[]
  raw: string
}

/**
 * What the fake mail server does with the next messages: take them, refuse
 * them with an answer of its own, or stop answering once the message is
 * handed over, as a hanging server does.
 */
export type SmtpBehaviour = 'accept' | 'refuse' | 'hang'

function headersOf(block: string): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const line of block.replace(/\r\n[ \t]+/g, ' ').split('\r\n')) {
    const colon = line.indexOf(':')
    if (colon > 0) headers[line.slice(0, colon).toLowerCase()] = line.slice(colon + 1).trim()
  }
  return headers
}

function partOf(text: string): Part {
  const split = text.indexOf('\r\n\r\n')
  const headers = headersOf(split < 0 ? text : text.slice(0, split))
  const content = split < 0 ? '' : text.slice(split + 4)
  const encoding = (headers['content-transfer-encoding'] ?? '7bit').toLowerCase()
  const body =
    encoding === 'base64'
      ? Buffer.from(content.replace(/\s+/g, ''), 'base64')
      : encoding === 'quoted-printable'
        ? Buffer.from(
            content
              .replace(/=\r\n/g, '')
              .replace(/=([0-9A-F]{2})/g, (_, hex: string) =>
                String.fromCharCode(Number.parseInt(hex, 16)),
              ),
            'latin1',
          )
        : Buffer.from(content, 'latin1')
  return { headers, body }
}

/** The parts of a message that are not themselves containers. */
function leavesOf(text: string): Part[] {
  const part = partOf(text)
  const type = part.headers['content-type'] ?? 'text/plain'
  const boundary = /^multipart\/.*boundary="?([^";]+)"?/i.exec(type)?.[1]
  if (!boundary) return [part]
  const split = text.indexOf('\r\n\r\n')
  return text
    .slice(split + 4)
    .split(`--${boundary}`)
    .slice(1, -1)
    .flatMap((inner) => leavesOf(inner.replace(/^\r\n/, '').replace(/\r\n$/, '')))
}

function mailOf(envelope: ReceivedMail['envelope'], raw: string): ReceivedMail {
  const leaves = leavesOf(raw)
  const isAttachment = (part: Part) =>
    (part.headers['content-disposition'] ?? '').startsWith('attachment')
  return {
    envelope,
    headers: partOf(raw).headers,
    bodies: leaves
      .filter((part) => !isAttachment(part))
      .map((part) => ({
        contentType: (part.headers['content-type'] ?? 'text/plain').split(';')[0] as string,
        text: part.body.toString('utf8').replace(/\r\n/g, '\n'),
      })),
    attachments: leaves.filter(isAttachment).map((part) => ({
      fileName: /filename="?([^";]+)"?/.exec(part.headers['content-disposition'] ?? '')?.[1] ?? '',
      contentType: (part.headers['content-type'] ?? '').split(';')[0] as string,
      content: part.body,
    })),
    raw,
  }
}

/**
 * A mail server for tests: it listens on a local port, speaks enough SMTP for
 * one message per connection and keeps what it took. Nothing leaves the
 * machine. It offers neither TLS nor a login.
 */
export async function startFakeSmtpServer() {
  const received: ReceivedMail[] = []
  const sockets = new Set<Socket>()
  let behaviour: SmtpBehaviour = 'accept'
  /** Addresses the server does not take: it refuses the message for them alone. */
  const unknown = new Set<string>()

  const server = createServer((socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', () => {})
    socket.setEncoding('latin1')
    let buffer = ''
    let data: string | undefined
    let envelope: ReceivedMail['envelope'] = { from: '', to: [] }
    const say = (line: string) => socket.write(`${line}\r\n`)
    say('220 mail.example.test ESMTP fake')

    socket.on('data', (chunk: string) => {
      buffer += chunk
      for (;;) {
        if (data !== undefined) {
          const end = buffer.indexOf('\r\n.\r\n')
          if (end < 0) return
          data = buffer.slice(0, end).replace(/\r\n\.\./g, '\r\n.')
          buffer = buffer.slice(end + 5)
          // A hanging server takes the message and never says so.
          if (behaviour === 'hang') return
          if (behaviour === 'refuse') say('554 5.7.1 Message refused by policy')
          else {
            received.push(mailOf(envelope, data))
            say(`250 2.0.0 Ok: queued as FAKE${received.length}`)
          }
          data = undefined
          envelope = { from: '', to: [] }
          continue
        }
        const end = buffer.indexOf('\r\n')
        if (end < 0) return
        const line = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        const command = line.slice(0, 4).toUpperCase()
        if (command === 'EHLO' || command === 'HELO') say('250 mail.example.test')
        else if (command === 'MAIL') {
          envelope.from = /<([^>]*)>/.exec(line)?.[1] ?? ''
          say('250 2.1.0 Ok')
        } else if (command === 'RCPT') {
          const address = /<([^>]*)>/.exec(line)?.[1] ?? ''
          if (unknown.has(address)) say('550 5.1.1 Recipient address rejected: unknown user')
          else {
            envelope.to.push(address)
            say('250 2.1.5 Ok')
          }
        } else if (command === 'DATA') {
          data = ''
          say('354 End data with <CR><LF>.<CR><LF>')
        } else if (command === 'RSET') say('250 2.0.0 Ok')
        else if (command === 'QUIT') {
          say('221 2.0.0 Bye')
          socket.end()
        } else say('502 5.5.2 Command not recognized')
      }
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as { port: number }

  return {
    host: '127.0.0.1',
    port,
    /** Every message the server took, the oldest first. */
    received,
    /** Decides what the server does from now on. */
    behave(next: SmtpBehaviour) {
      behaviour = next
    },
    /** The addresses the server does not know: it refuses each of them, and takes the others. */
    unknownRecipients: unknown,
    async stop() {
      for (const socket of sockets) socket.destroy()
      await new Promise((resolve) => server.close(resolve))
    },
  }
}

export type FakeSmtpServer = Awaited<ReturnType<typeof startFakeSmtpServer>>
