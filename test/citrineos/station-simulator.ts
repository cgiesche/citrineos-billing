/**
 * The station simulator of the fixture capture: a scripted OCPP-J client that
 * plays one Station towards the test CitrineOS. It sends exactly the calls a
 * scenario lists, with the timestamps and meter readings the scenario gives,
 * and returns what CitrineOS answers. It has no behaviour of its own, so it
 * also sends what a well-behaved Station would not, such as a start with a
 * token CitrineOS has just refused.
 */

export type OcppProtocol = 'ocpp1.6' | 'ocpp2.0.1'

export type SimulatedStation = {
  /** Sends one call and resolves with the payload of CitrineOS's answer. */
  call<Response = Record<string, unknown>>(action: string, payload: object): Promise<Response>
  disconnect(): Promise<void>
}

const CALL = 2
const CALL_RESULT = 3
const CALL_ERROR = 4
const ANSWER_TIMEOUT_MS = 20_000

export async function connectStation(options: {
  /** Websocket address of CitrineOS without the Station's name, e.g. `ws://127.0.0.1:18081`. */
  url: string
  /** The name the Station connects under; CitrineOS calls it `ocppConnectionName`. */
  name: string
  protocol: OcppProtocol
}): Promise<SimulatedStation> {
  const socket = new WebSocket(`${options.url}/${encodeURIComponent(options.name)}`, [
    options.protocol,
  ])
  const waiting = new Map<
    string,
    { resolve: (payload: unknown) => void; reject: (error: Error) => void }
  >()
  let nextMessageId = 1

  socket.addEventListener('message', (event) => {
    const frame = JSON.parse(String(event.data)) as [number, string, ...unknown[]]
    const [type, messageId] = frame
    if (type === CALL) {
      // CitrineOS asks the Station for something (a report, a configuration).
      // The capture needs none of it; the Station declines.
      socket.send(JSON.stringify([CALL_ERROR, messageId, 'NotImplemented', '', {}]))
      return
    }
    const call = waiting.get(messageId)
    if (!call) return
    waiting.delete(messageId)
    if (type === CALL_RESULT) call.resolve(frame[2])
    else call.reject(new Error(`CitrineOS answered with an error: ${JSON.stringify(frame)}`))
  })

  await new Promise<void>((resolve, reject) => {
    socket.addEventListener('open', () => resolve(), { once: true })
    socket.addEventListener(
      'error',
      () => reject(new Error(`Station ${options.name} could not connect to ${options.url}`)),
      { once: true },
    )
  })
  if (socket.protocol !== options.protocol) {
    socket.close()
    throw new Error(`CitrineOS did not accept ${options.protocol} for Station ${options.name}`)
  }

  return {
    call<Response>(action: string, payload: object) {
      const messageId = `${options.name}-${nextMessageId++}`
      return new Promise<Response>((resolve, reject) => {
        const timeout = setTimeout(() => {
          waiting.delete(messageId)
          reject(new Error(`No answer from CitrineOS to ${action} of Station ${options.name}`))
        }, ANSWER_TIMEOUT_MS)
        waiting.set(messageId, {
          resolve: (answer) => {
            clearTimeout(timeout)
            resolve(answer as Response)
          },
          reject: (error) => {
            clearTimeout(timeout)
            reject(error)
          },
        })
        socket.send(JSON.stringify([CALL, messageId, action, payload]))
      })
    },
    disconnect() {
      return new Promise<void>((resolve) => {
        if (socket.readyState === WebSocket.CLOSED) return resolve()
        socket.addEventListener('close', () => resolve(), { once: true })
        socket.close()
      })
    },
  }
}
