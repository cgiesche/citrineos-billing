import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../../src/server/app.ts'
import { openDatabase } from '../../src/server/db/client.ts'
import { startTestApp, type TestApp, testConfig } from '../support/app.ts'

describe('the health endpoint', () => {
  let t: TestApp
  beforeAll(async () => {
    t = await startTestApp()
  })
  afterAll(() => t.stop())

  it('answers without a session that the service is up while the database is reachable', async () => {
    const response = await t.app.inject({ method: 'GET', url: '/health' })

    expect(response.statusCode).toBe(200)
    expect(response.json()).toEqual({ status: 'ok' })
    expect(response.headers['cache-control']).toBe('no-store')
  })

  it('answers 503 while the database is unreachable, and says nothing about why', async () => {
    // Nothing listens on port 1: every connection is refused.
    const unreachable = await openDatabase('postgres://billing:secret@127.0.0.1:1/billing')
    const app = await buildApp({
      config: testConfig(t.provider),
      db: unreachable.db,
      citrineos: {
        missingFromSchema: () => Promise.reject(new Error('this test has no CitrineOS')),
        read: () => Promise.reject(new Error('this test has no CitrineOS')),
      },
    })
    try {
      const response = await app.inject({ method: 'GET', url: '/health' })

      expect(response.statusCode).toBe(503)
      expect(response.json()).toEqual({ status: 'unavailable' })
    } finally {
      await app.close()
      await unreachable.close()
    }
  })
})
