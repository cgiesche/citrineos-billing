import { eq, lte } from 'drizzle-orm'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import * as oidc from 'openid-client'
import type { Config } from '../config.ts'
import type { Database } from '../db/client.ts'
import { loginAttempts } from '../db/schema.ts'
import { carriesAccessClaim } from './access-claim.ts'
import { type SessionStore, sessionLifetimeSeconds } from './sessions.ts'

// The `__Host-` prefix makes the browser refuse the cookie unless it is
// secure, host-only and valid for the whole site.
export const sessionCookie = '__Host-session'
const loginCookie = '__Host-login'
const loginAttemptSeconds = 10 * 60

const cookieOptions = { path: '/', httpOnly: true, secure: true, sameSite: 'lax' } as const

type LoginOptions = {
  config: Pick<Config, 'publicUrl' | 'oidc' | 'accessClaim'>
  db: Database
  sessions: SessionStore
  now: () => Date
}

/**
 * Login and logout: the server-side Authorization Code flow with PKCE against
 * whatever provider the issuer URL discovers. Nothing here knows a provider.
 */
export function registerLogin(app: FastifyInstance, options: LoginOptions) {
  const { config, db, sessions, now } = options
  const redirectUri = `${config.publicUrl}/auth/callback`

  // Discovery happens at the first login, not at startup, so the service
  // comes up while the provider is still starting; a failure is retried.
  let discovered: Promise<oidc.Configuration> | undefined
  const provider = () => {
    discovered ??= oidc
      .discovery(
        new URL(config.oidc.issuerUrl),
        config.oidc.clientId,
        config.oidc.clientSecret,
        undefined,
        // A provider reached by service name inside a Docker network is plain HTTP.
        config.oidc.issuerUrl.startsWith('http:')
          ? { execute: [oidc.allowInsecureRequests] }
          : undefined,
      )
      .catch((error) => {
        discovered = undefined
        throw error
      })
    return discovered
  }

  app.get('/auth/login', async (request, reply) => {
    let configuration: oidc.Configuration
    try {
      configuration = await provider()
    } catch (error) {
      request.log.error({ err: error }, 'login could not reach the OIDC provider')
      return reply.redirect('/login-failed')
    }
    const state = oidc.randomState()
    const nonce = oidc.randomNonce()
    const codeVerifier = oidc.randomPKCECodeVerifier()
    const at = now()
    await db.delete(loginAttempts).where(lte(loginAttempts.expiresAt, at))
    await db.insert(loginAttempts).values({
      state,
      nonce,
      codeVerifier,
      expiresAt: new Date(at.getTime() + loginAttemptSeconds * 1000),
    })
    const url = oidc.buildAuthorizationUrl(configuration, {
      redirect_uri: redirectUri,
      scope: 'openid profile email',
      state,
      nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(codeVerifier),
      code_challenge_method: 'S256',
    })
    return reply
      .setCookie(loginCookie, state, { ...cookieOptions, maxAge: loginAttemptSeconds })
      .redirect(url.href)
  })

  app.get('/auth/callback', async (request, reply) => {
    const failed = (reason: string, error?: unknown) => {
      request.log.warn({ reason, err: error }, 'login failed')
      return reply.redirect('/login-failed')
    }

    // The state must be the one this browser started with.
    const state = request.cookies[loginCookie]
    reply.clearCookie(loginCookie, cookieOptions)
    const query = request.query as Record<string, unknown>
    if (!state || query.state !== state) return failed('state does not match this browser')

    const [attempt] = await db
      .delete(loginAttempts)
      .where(eq(loginAttempts.state, state))
      .returning()
    if (!attempt || attempt.expiresAt <= now()) return failed('login attempt unknown or expired')

    let tokens: Awaited<ReturnType<typeof oidc.authorizationCodeGrant>>
    try {
      tokens = await oidc.authorizationCodeGrant(
        await provider(),
        new URL(request.url, config.publicUrl),
        {
          expectedState: attempt.state,
          expectedNonce: attempt.nonce,
          pkceCodeVerifier: attempt.codeVerifier,
          idTokenExpected: true,
        },
      )
    } catch (error) {
      return failed('the provider did not complete the login', error)
    }
    const claims = tokens.claims()
    if (!claims || !tokens.id_token) return failed('the provider sent no ID token')

    if (!carriesAccessClaim(claims, config.accessClaim)) {
      request.log.info(
        { issuer: claims.iss, subject: claims.sub },
        'login refused: no access claim',
      )
      return reply.redirect('/no-access')
    }

    const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : undefined)
    const email = text(claims.email)
    const userId = await sessions.recordLogin({
      issuer: claims.iss,
      subject: claims.sub,
      displayName: text(claims.name) ?? text(claims.preferred_username) ?? email ?? claims.sub,
      email: email ?? null,
    })
    const token = await sessions.start(userId, tokens.id_token)
    return reply
      .setCookie(sessionCookie, token, { ...cookieOptions, maxAge: sessionLifetimeSeconds })
      .redirect('/')
  })

  // Logout ends the local session, and the provider's session too when the
  // provider advertises a logout endpoint. Without a session (the "no access"
  // page) it still ends the provider's, so another account can be tried.
  app.post('/auth/logout', async (request, reply) => {
    // Only the application's own pages may log a User out.
    const origin = request.headers.origin
    if (origin !== undefined && origin !== config.publicUrl) return reply.code(403).send()

    const token = request.cookies[sessionCookie]
    const idToken = token ? await sessions.end(token) : undefined
    reply.clearCookie(sessionCookie, cookieOptions)

    const configuration = await provider().catch((error) => {
      request.log.warn({ err: error }, 'logout could not reach the provider')
      return undefined
    })
    if (!configuration?.serverMetadata().end_session_endpoint) return reply.redirect('/', 303)
    const url = oidc.buildEndSessionUrl(configuration, {
      post_logout_redirect_uri: `${config.publicUrl}/`,
      ...(idToken ? { id_token_hint: idToken } : {}),
    })
    return reply.redirect(url.href, 303)
  })
}

/** The User behind a request's session cookie, if the session is live. */
export function sessionUserOf(sessions: SessionStore, request: FastifyRequest) {
  const token = request.cookies[sessionCookie]
  return token ? sessions.userOf(token) : undefined
}
