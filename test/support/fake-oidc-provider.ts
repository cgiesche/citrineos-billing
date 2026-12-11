import { createHash, randomUUID } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import fastify from 'fastify'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'

/**
 * A fake OpenID Connect provider for tests: discovery, Authorization Code flow
 * with PKCE, signed ID tokens and RP-initiated logout, on a local port.
 *
 * It has no login form. The test says who is at the keyboard with
 * `signInAs`; every authorization request is then answered for that account
 * at once, as a provider does for a browser that already holds its session.
 */
export type FakeAccount = {
  subject: string
  name?: string
  email?: string
  /** Further ID token claims, for example the access claim. */
  claims?: Record<string, unknown>
}

export type FakeOidcProvider = {
  issuer: string
  client: { id: string; secret: string }
  /** The account every following authorization request is answered for. */
  signInAs(account: FakeAccount): void
  /** Makes the provider answer authorization requests with this error instead. */
  refuseWith(error: string): void
  /** Logout requests the provider received, oldest first. */
  endedSessions: { idTokenHint: string | undefined; postLogoutRedirectUri: string | undefined }[]
  /** Access tokens handed out to the client itself (client-credentials grant), oldest first. */
  serviceTokens: string[]
  stop(): Promise<void>
}

type Grant = { account: FakeAccount; nonce: string | undefined; codeChallenge: string }

export async function startFakeOidcProvider(
  options: { logoutEndpoint?: boolean } = {},
): Promise<FakeOidcProvider> {
  const { logoutEndpoint = true } = options
  const client = { id: 'billing-test', secret: randomUUID() }
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const keyId = 'fake-key-1'
  const grants = new Map<string, Grant>()
  const endedSessions: FakeOidcProvider['endedSessions'] = []
  const serviceTokens: string[] = []
  let account: FakeAccount | undefined
  let refusal: string | undefined

  const app = fastify()
  app.addContentTypeParser(
    'application/x-www-form-urlencoded',
    { parseAs: 'string' },
    (_request, body, done) => done(null, Object.fromEntries(new URLSearchParams(String(body)))),
  )
  // Known once the server listens, below; the handlers read it per request.
  let issuer = ''

  app.get('/.well-known/openid-configuration', () => ({
    issuer,
    authorization_endpoint: `${issuer}/authorize`,
    token_endpoint: `${issuer}/token`,
    jwks_uri: `${issuer}/jwks`,
    ...(logoutEndpoint ? { end_session_endpoint: `${issuer}/logout` } : {}),
    response_types_supported: ['code'],
    subject_types_supported: ['public'],
    id_token_signing_alg_values_supported: ['RS256'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
  }))

  app.get('/jwks', async () => ({
    keys: [{ ...(await exportJWK(publicKey)), kid: keyId, alg: 'RS256', use: 'sig' }],
  }))

  app.get('/authorize', (request, reply) => {
    const query = request.query as Record<string, string | undefined>
    if (query.client_id !== client.id || !query.redirect_uri) {
      return reply.code(400).send('unknown client or missing redirect_uri')
    }
    if (query.response_type !== 'code' || query.code_challenge_method !== 'S256') {
      return reply.code(400).send('only the code flow with PKCE (S256) is supported')
    }
    const back = new URL(query.redirect_uri)
    if (query.state) back.searchParams.set('state', query.state)
    if (refusal) {
      back.searchParams.set('error', refusal)
    } else {
      if (!account) return reply.code(500).send('the test did not call signInAs')
      const code = randomUUID()
      grants.set(code, {
        account,
        nonce: query.nonce,
        codeChallenge: query.code_challenge ?? '',
      })
      back.searchParams.set('code', code)
    }
    return reply.redirect(back.href)
  })

  app.post('/token', async (request, reply) => {
    const body = request.body as Record<string, string | undefined>
    const basic = request.headers.authorization?.match(/^Basic (.+)$/)?.[1]
    const [basicId, basicSecret] = basic
      ? Buffer.from(basic, 'base64').toString().split(':').map(decodeURIComponent)
      : []
    if (
      (basicId ?? body.client_id) !== client.id ||
      (basicSecret ?? body.client_secret) !== client.secret
    ) {
      return reply.code(401).send({ error: 'invalid_client' })
    }
    if (body.grant_type === 'client_credentials') {
      const token = randomUUID()
      serviceTokens.push(token)
      return { access_token: token, token_type: 'Bearer', expires_in: 300 }
    }
    const grant = body.code ? grants.get(body.code) : undefined
    if (body.code) grants.delete(body.code)
    const challenge = createHash('sha256')
      .update(body.code_verifier ?? '')
      .digest('base64url')
    if (body.grant_type !== 'authorization_code' || !grant || challenge !== grant.codeChallenge) {
      return reply.code(400).send({ error: 'invalid_grant' })
    }
    const { subject, name, email, claims } = grant.account
    const idToken = await new SignJWT({ ...claims, name, email, nonce: grant.nonce })
      .setProtectedHeader({ alg: 'RS256', kid: keyId })
      .setIssuer(issuer)
      .setSubject(subject)
      .setAudience(client.id)
      .setIssuedAt()
      .setExpirationTime('5 minutes')
      .sign(privateKey)
    return { access_token: randomUUID(), token_type: 'Bearer', expires_in: 300, id_token: idToken }
  })

  app.get('/logout', (request, reply) => {
    const query = request.query as Record<string, string | undefined>
    endedSessions.push({
      idTokenHint: query.id_token_hint,
      postLogoutRedirectUri: query.post_logout_redirect_uri,
    })
    if (query.post_logout_redirect_uri) return reply.redirect(query.post_logout_redirect_uri)
    return reply.send('signed out')
  })

  await app.listen({ host: '127.0.0.1', port: 0 })
  issuer = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`

  return {
    issuer,
    client,
    signInAs(next) {
      account = next
      refusal = undefined
    },
    refuseWith(error) {
      refusal = error
    },
    endedSessions,
    serviceTokens,
    stop: () => app.close(),
  }
}
