import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startPoll } from './poll.ts'
import type { SyncOutcome } from './sync.ts'

const done: SyncOutcome = { outcome: 'done', transactions: 0, authorizations: 0, stations: 0 }
const hour = 60 * 60 * 1000

describe('the background poll', () => {
  const logged: { level: string; message: string }[] = []
  const log = {
    info: (_: object, message: string) => logged.push({ level: 'info', message }),
    error: (_: object, message: string) => logged.push({ level: 'error', message }),
  }

  beforeEach(() => {
    vi.useFakeTimers()
    logged.length = 0
  })
  afterEach(() => vi.useRealTimers())

  it('syncs at startup and then once every interval', async () => {
    const run = vi.fn(async () => done)

    const stop = startPoll({ run, intervalMinutes: 60, log })
    expect(run).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(hour - 1)
    expect(run).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(run).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(2 * hour)
    expect(run).toHaveBeenCalledTimes(4)
    stop()
  })

  it('follows the configured interval', async () => {
    const run = vi.fn(async () => done)

    const stop = startPoll({ run, intervalMinutes: 5, log })
    await vi.advanceTimersByTimeAsync(hour)

    expect(run).toHaveBeenCalledTimes(1 + 12)
    stop()
  })

  it('tries again at the next interval after a sync that failed', async () => {
    const outcomes: (() => Promise<SyncOutcome>)[] = [
      async () => ({ outcome: 'failed', error: new Error('CitrineOS is down') }),
      async () => {
        throw new Error('the database is down')
      },
      async () => ({ outcome: 'schemaMismatch', missing: ['Transactions.totalKwh'] }),
      async () => done,
    ]
    const run = vi.fn(() => (outcomes.shift() ?? (async () => done))())

    const stop = startPoll({ run, intervalMinutes: 60, log })
    await vi.advanceTimersByTimeAsync(3 * hour)

    expect(run).toHaveBeenCalledTimes(4)
    expect(logged).toEqual([
      { level: 'error', message: 'sync failed' },
      { level: 'error', message: 'sync failed' },
      { level: 'error', message: "sync stopped: CitrineOS's schema lacks Transactions.totalKwh" },
      { level: 'info', message: 'sync done' },
    ])
    stop()
  })

  it('stops when it is told to', async () => {
    const run = vi.fn(async () => done)

    const stop = startPoll({ run, intervalMinutes: 60, log })
    stop()
    await vi.advanceTimersByTimeAsync(3 * hour)

    expect(run).toHaveBeenCalledTimes(1)
  })
})
