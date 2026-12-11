import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { accessClaim, publicUrl, startTestApp, type TestApp, timeZone } from '../support/app.ts'

/** What the UI needs of the Jurisdiction of the instance, which is Germany. */
const jurisdiction = {
  code: 'DE',
  country: 'DE',
  cancellationInvoice: { title: { de: 'Stornorechnung', en: 'Cancellation Invoice' } },
  currency: 'EUR',
  operatorTaxIdentifiers: [
    { scheme: 'steuernummer', label: { de: 'Steuernummer', en: 'Steuernummer (tax number)' } },
    { scheme: 'ustIdNr', label: { de: 'USt-IdNr.', en: 'USt-IdNr. (VAT ID)' } },
  ],
  customerTaxIdentifiers: [
    {
      scheme: 'ustIdNr',
      label: { de: 'USt-IdNr.', en: 'USt-IdNr. (VAT ID)' },
      customerKinds: ['business'],
    },
  ],
}

import type { Browser } from '../support/browser.ts'

const hours = 60 * 60 * 1000

const erika = {
  subject: 'user-erika',
  name: 'Erika Mustermann',
  email: 'erika@example.test',
  claims: { [accessClaim.name]: ['staff', accessClaim.value] },
}

/** What the logged-in User sees of themselves, or the refusal. */
async function whoAmI(browser: Browser) {
  const page = await browser.get('/trpc/session.me')
  if (page.status !== 200) return { status: page.status }
  const { result } = page.json() as { result: { data: unknown } }
  return { status: 200, user: result.data }
}

describe('login', () => {
  let t: TestApp
  beforeAll(async () => {
    t = await startTestApp()
  })
  afterAll(() => t.stop())

  it('gives an account with the access claim a session and lands it in the application', async () => {
    t.provider.signInAs(erika)
    const browser = t.openBrowser()

    const page = await browser.get('/auth/login')

    expect(page.url).toBe(`${publicUrl}/`)
    expect(await whoAmI(browser)).toEqual({
      status: 200,
      user: {
        displayName: 'Erika Mustermann',
        email: 'erika@example.test',
        timeZone,
        jurisdiction,
      },
    })
  })

  it('keeps the session in an opaque, HTTP-only, secure cookie', async () => {
    t.provider.signInAs(erika)
    const browser = t.openBrowser()

    await browser.get('/auth/login')

    const header = browser.setCookieHeaders.find((h) => h.startsWith('__Host-session='))
    expect(header).toMatch(/; HttpOnly/i)
    expect(header).toMatch(/; Secure/i)
    expect(header).toMatch(/; SameSite=Lax/i)
    expect(header).toMatch(/; Max-Age=43200/i)
    const value = browser.cookies()['__Host-session'] ?? ''
    expect(value).toMatch(/^[\w-]{40,}$/)
    expect(value).not.toContain('.') // not a token that carries data
  })

  it.each([
    ['no access claim at all', {}],
    ['another value in the claim', { [accessClaim.name]: ['staff'] }],
    ['the value in another claim', { roles: [accessClaim.value] }],
  ])('shows an account with %s the "no access" page and gives it no session', async (_, claims) => {
    t.provider.signInAs({ subject: 'user-stranger', name: 'A Stranger', claims })
    const browser = t.openBrowser()

    const page = await browser.get('/auth/login')

    expect(page.url).toBe(`${publicUrl}/no-access`)
    expect(browser.cookies()).not.toHaveProperty('__Host-session')
    expect(await whoAmI(browser)).toEqual({ status: 401 })
  })

  it('accepts a claim that is a single value rather than a list', async () => {
    t.provider.signInAs({
      subject: 'user-single',
      claims: { [accessClaim.name]: accessClaim.value },
    })
    const browser = t.openBrowser()

    await browser.get('/auth/login')

    expect(await whoAmI(browser)).toMatchObject({ status: 200 })
  })

  it('shows the display name and email last seen for the same subject', async () => {
    t.provider.signInAs({ ...erika, subject: 'user-renamed' })
    await t.openBrowser().get('/auth/login')

    t.provider.signInAs({
      ...erika,
      subject: 'user-renamed',
      name: 'Erika Musterfrau',
      email: 'musterfrau@example.test',
    })
    const browser = t.openBrowser()
    await browser.get('/auth/login')

    expect(await whoAmI(browser)).toEqual({
      status: 200,
      user: {
        displayName: 'Erika Musterfrau',
        email: 'musterfrau@example.test',
        timeZone,
        jurisdiction,
      },
    })
  })

  it('falls back to the subject as display name when the provider sends no name', async () => {
    t.provider.signInAs({ subject: 'user-nameless', claims: erika.claims })
    const browser = t.openBrowser()
    await browser.get('/auth/login')

    expect(await whoAmI(browser)).toEqual({
      status: 200,
      user: { displayName: 'user-nameless', email: null, timeZone, jurisdiction },
    })
  })

  it('shows the "login failed" page when the provider refuses', async () => {
    t.provider.refuseWith('access_denied')
    const browser = t.openBrowser()

    const page = await browser.get('/auth/login')

    expect(page.url).toBe(`${publicUrl}/login-failed`)
    expect(await whoAmI(browser)).toEqual({ status: 401 })
  })

  it('refuses a callback that this browser did not start', async () => {
    t.provider.signInAs(erika)
    const browser = t.openBrowser()

    const page = await browser.get('/auth/callback?code=stolen&state=someone-elses')

    expect(page.url).toBe(`${publicUrl}/login-failed`)
    expect(await whoAmI(browser)).toEqual({ status: 401 })
  })

  describe('API without a session', () => {
    it('refuses a request without a cookie', async () => {
      expect(await whoAmI(t.openBrowser())).toEqual({ status: 401 })
    })

    it('refuses a request with a made-up cookie', async () => {
      const browser = t.openBrowser()
      browser.setCookie('__Host-session', 'made-up-token')

      expect(await whoAmI(browser)).toEqual({ status: 401 })
    })
  })

  describe('session lifetime', () => {
    it('ends the session 12 hours after login, however it was used', async () => {
      t.provider.signInAs(erika)
      const browser = t.openBrowser()
      await browser.get('/auth/login')

      t.advanceClock(11 * hours)
      expect(await whoAmI(browser)).toMatchObject({ status: 200 })

      // Use at 11 hours did not renew it.
      t.advanceClock(1 * hours - 1000)
      expect(await whoAmI(browser)).toMatchObject({ status: 200 })

      t.advanceClock(1000)
      expect(await whoAmI(browser)).toEqual({ status: 401 })
    })
  })

  describe('logout', () => {
    it("ends the local session and the provider's session", async () => {
      t.provider.signInAs(erika)
      const browser = t.openBrowser()
      await browser.get('/auth/login')
      const token = browser.cookies()['__Host-session'] ?? ''
      const before = t.provider.endedSessions.length

      const page = await browser.post('/auth/logout')

      // The provider was told whose session ends, and sent the browser back.
      const ended = t.provider.endedSessions.slice(before)
      expect(ended).toHaveLength(1)
      expect(ended[0]?.idTokenHint).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/)
      expect(ended[0]?.postLogoutRedirectUri).toBe(`${publicUrl}/`)
      expect(page.url).toBe(`${publicUrl}/`)
      expect(browser.cookies()).not.toHaveProperty('__Host-session')

      // The session is gone on the server, not just in this browser.
      const thief = t.openBrowser()
      thief.setCookie('__Host-session', token)
      expect(await whoAmI(thief)).toEqual({ status: 401 })
    })
  })
})

describe('logout asked for by another site', () => {
  it('is refused and leaves the session alone', async () => {
    const t = await startTestApp()
    t.provider.signInAs(erika)
    const browser = t.openBrowser()
    await browser.get('/auth/login')

    const response = await t.app.inject({
      method: 'POST',
      url: '/auth/logout',
      cookies: browser.cookies(),
      headers: { origin: 'https://elsewhere.example.test' },
    })

    expect(response.statusCode).toBe(403)
    expect(await whoAmI(browser)).toMatchObject({ status: 200 })
    expect(t.provider.endedSessions).toEqual([])
    await t.stop()
  })
})

describe('logout at a provider without a logout endpoint', () => {
  let t: TestApp
  beforeAll(async () => {
    t = await startTestApp({ providerLogoutEndpoint: false })
  })
  afterAll(() => t.stop())

  it('ends the local session and returns to the application', async () => {
    t.provider.signInAs(erika)
    const browser = t.openBrowser()
    await browser.get('/auth/login')

    const response = await t.app.inject({
      method: 'POST',
      url: '/auth/logout',
      cookies: browser.cookies(),
    })

    expect(response.statusCode).toBe(303)
    expect(response.headers.location).toBe('/')
    expect(await whoAmI(browser)).toEqual({ status: 401 })
    expect(t.provider.endedSessions).toEqual([])
  })
})

describe('login while the provider is unreachable', () => {
  it('shows the "login failed" page', async () => {
    const t = await startTestApp()
    const browser = t.openBrowser()
    await t.provider.stop()

    const page = await browser.get('/auth/login')

    expect(page.url).toBe(`${publicUrl}/login-failed`)
    await t.stop()
  })
})
