import type { SyncOutcome } from './sync.ts'

type Log = {
  info(details: object, message: string): void
  error(details: object, message: string): void
}

/** Says in the log how a sync ended; `trigger` is what started it. */
export function logSyncOutcome(
  log: Log,
  trigger: 'poll' | 'syncNow' | 'invoicingRun',
  outcome: SyncOutcome,
) {
  switch (outcome.outcome) {
    case 'done': {
      const { outcome: _, ...copied } = outcome
      return log.info({ trigger, ...copied }, 'sync done')
    }
    case 'running':
      return log.info({ trigger }, 'sync skipped: another sync is running')
    case 'schemaMismatch':
      return log.error(
        { trigger, missing: outcome.missing },
        `sync stopped: CitrineOS's schema lacks ${outcome.missing.join(', ')}`,
      )
    case 'failed':
      return log.error({ trigger, err: outcome.error }, 'sync failed')
  }
}

/**
 * The background poll: an in-process timer that syncs once at startup, which
 * is also the schema check at startup, and then at every interval. A sync
 * that fails is retried at the next interval; nothing stops the timer but
 * the returned function.
 */
export function startPoll(options: {
  run: () => Promise<SyncOutcome>
  intervalMinutes: number
  log: Log
}): () => void {
  const { run, intervalMinutes, log } = options
  const poll = async () => {
    try {
      logSyncOutcome(log, 'poll', await run())
    } catch (error) {
      // The database itself did not answer: not even the failure could be stored.
      log.error({ trigger: 'poll', err: error }, 'sync failed')
    }
  }
  void poll()
  const timer = setInterval(poll, intervalMinutes * 60 * 1000)
  // The timer alone does not keep the process alive.
  timer.unref()
  return () => clearInterval(timer)
}
