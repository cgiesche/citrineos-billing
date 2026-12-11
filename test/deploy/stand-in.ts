import { createServer } from 'node:http'

/**
 * Stands in for Hasura and for the OIDC provider in the check of the example
 * Compose file: it answers a discovery request and a GraphQL request, enough
 * to show that the service reaches both by service name. It grants no token
 * and holds no data, so a sync against it fails, as it should.
 */
const discovery = '/.well-known/openid-configuration'

createServer((request, response) => {
  const url = new URL(request.url ?? '/', `http://${request.headers.host}`)
  const answer = (status: number, body: unknown) => {
    response.writeHead(status, { 'content-type': 'application/json' })
    response.end(JSON.stringify(body))
  }
  if (request.method === 'GET' && url.pathname.endsWith(discovery)) {
    const issuer = url.href.slice(0, -discovery.length)
    return answer(200, {
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      jwks_uri: `${issuer}/jwks`,
      response_types_supported: ['code'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: ['RS256'],
    })
  }
  if (request.method === 'POST' && url.pathname === '/v1/graphql') {
    return answer(200, { errors: [{ message: 'a stand-in, not a CitrineOS' }] })
  }
  return answer(404, { error: 'not found' })
}).listen(8080, '0.0.0.0')
