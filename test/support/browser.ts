import type { FastifyInstance } from 'fastify'

export type Page = { status: number; url: string; body: string; json: () => unknown }

/**
 * A minimal browser for tests: it keeps cookies per origin and follows
 * redirects. Requests to the application's public URL go straight into the
 * Fastify instance; anything else (the fake OIDC provider) goes over HTTP.
 */
export function openBrowser(app: FastifyInstance, publicUrl: string) {
  const jars = new Map<string, Map<string, string>>()
  /** Every Set-Cookie header the application sent, for checking attributes. */
  const setCookieHeaders: string[] = []

  const jar = (origin: string) => {
    let cookies = jars.get(origin)
    if (!cookies) {
      cookies = new Map()
      jars.set(origin, cookies)
    }
    return cookies
  }

  const remember = (origin: string, headers: string[]) => {
    for (const header of headers) {
      const [pair = '', ...attributes] = header.split(';').map((part) => part.trim())
      const name = pair.slice(0, pair.indexOf('='))
      const value = pair.slice(pair.indexOf('=') + 1)
      const gone = attributes.some((a) => /^max-age=0$/i.test(a)) || value === ''
      if (gone) jar(origin).delete(name)
      else jar(origin).set(name, value)
    }
  }

  async function once(method: string, url: URL, payload?: unknown) {
    const cookie = [...jar(url.origin)].map(([name, value]) => `${name}=${value}`).join('; ')
    const headers: Record<string, string> = cookie ? { cookie } : {}
    if (url.origin === publicUrl) {
      const response = await app.inject({
        method: method as 'GET' | 'POST',
        url: url.pathname + url.search,
        headers,
        ...(payload === undefined ? {} : { payload: payload as object }),
      })
      const setCookie = [response.headers['set-cookie'] ?? []].flat()
      setCookieHeaders.push(...setCookie)
      remember(url.origin, setCookie)
      return {
        status: response.statusCode,
        location: response.headers.location as string | undefined,
        body: response.body,
      }
    }
    const response = await fetch(url, { method, headers, redirect: 'manual' })
    remember(url.origin, response.headers.getSetCookie())
    return {
      status: response.status,
      location: response.headers.get('location') ?? undefined,
      body: await response.text(),
    }
  }

  async function navigate(method: string, start: string, payload?: unknown): Promise<Page> {
    let url = new URL(start, publicUrl)
    for (let hop = 0; hop < 10; hop++) {
      const response = await once(method, url, payload)
      if (response.status >= 300 && response.status < 400 && response.location) {
        url = new URL(response.location, url)
        method = 'GET'
        payload = undefined
        continue
      }
      return {
        status: response.status,
        url: url.href,
        body: response.body,
        json: () => JSON.parse(response.body),
      }
    }
    throw new Error(`too many redirects from ${start}`)
  }

  return {
    get: (url: string) => navigate('GET', url),
    post: (url: string, payload?: unknown) => navigate('POST', url, payload),
    cookies: (origin = publicUrl) => Object.fromEntries(jar(origin)),
    setCookie: (name: string, value: string) => void jar(publicUrl).set(name, value),
    setCookieHeaders,
  }
}

export type Browser = ReturnType<typeof openBrowser>
