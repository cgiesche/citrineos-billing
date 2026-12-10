import { pino } from 'pino'
import type { LogLevel } from './config.ts'

/** Structured JSON on stdout. */
export function createLogger(level: LogLevel = 'info') {
  return pino({
    level,
    serializers: {
      // A login callback address carries the authorization code: log paths only.
      req: (request: { method: string; url: string }) => ({
        method: request.method,
        url: request.url.split('?')[0],
      }),
    },
  })
}
