/**
 * `pnpm capture:fixtures`: starts the test CitrineOS, lets the simulated
 * Stations charge, records what its Hasura answers as fixtures and removes
 * the stack again. See `test/citrineos/README.md`.
 *
 * `--keep` leaves the stack running for a look around.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { cast, playScenarios } from './scenarios.ts'

/** The tested CitrineOS release (spec section 15.5); names the Compose folder and the fixture folder. */
const CITRINEOS_VERSION = '2.1.0'
const OCPP_PORT = process.env.CAPTURE_OCPP_PORT ?? '18081'
const HASURA_PORT = process.env.CAPTURE_HASURA_PORT ?? '18090'
const HASURA_ADMIN_SECRET = 'capture-only'
/** The tenant CitrineOS ships and its unauthenticated websocket server puts Stations into. */
const TENANT_ID = 1

const here = import.meta.dirname
const composeFile = path.join(here, CITRINEOS_VERSION, 'docker-compose.yml')
const fixtureFolder = path.join(here, '..', 'fixtures', 'citrineos', CITRINEOS_VERSION)

function compose(...args: string[]) {
  execFileSync('docker', ['compose', '-f', composeFile, ...args], {
    stdio: 'inherit',
    env: { ...process.env, CAPTURE_OCPP_PORT: OCPP_PORT, CAPTURE_HASURA_PORT: HASURA_PORT },
  })
}

type GraphqlResponse = { data?: Record<string, unknown>; errors?: unknown }

/**
 * Asks Hasura as `role`. The fixtures are read as `user` of the tenant, the
 * role and claim the billing service's token carries (spec section 3.1);
 * `admin` only prepares the test data.
 */
async function hasura(query: string, role: 'admin' | 'user'): Promise<GraphqlResponse> {
  const response = await fetch(`http://127.0.0.1:${HASURA_PORT}/v1/graphql`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-hasura-admin-secret': HASURA_ADMIN_SECRET,
      'x-hasura-role': role,
      'x-hasura-tenant-id': String(TENANT_ID),
    },
    body: JSON.stringify({ query }),
  })
  const body = (await response.json()) as GraphqlResponse
  if (body.errors) throw new Error(`Hasura refused a query: ${JSON.stringify(body.errors)}`)
  return body
}

/** GraphQL input syntax for a plain value: JSON with unquoted keys. */
function input(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(input).join(', ')}]`
  if (value && typeof value === 'object') {
    const fields = Object.entries(value).map(([key, field]) => `${key}: ${input(field)}`)
    return `{${fields.join(', ')}}`
  }
  return JSON.stringify(value)
}

/** What an Operator sets up in CitrineOS before anyone charges: the Location and the Authorizations. */
async function createLocationAndAuthorizations() {
  const stamps = { tenantId: TENANT_ID, createdAt: 'now()', updatedAt: 'now()' }
  const { named, unnamed } = cast.authorizations
  await hasura(
    `mutation {
      insert_Locations_one(object: ${input({ ...cast.location, ...stamps })}) { id }
      insert_Authorizations(objects: ${input([
        {
          idToken: named.idToken,
          idTokenType: named.idTokenType,
          status: 'Accepted',
          additionalInfo: [{ type: 'name', additionalIdToken: named.name }],
          ...stamps,
        },
        {
          idToken: unnamed.idToken,
          idTokenType: unnamed.idTokenType,
          status: 'Accepted',
          ...stamps,
        },
      ])}) { affected_rows }
    }`,
    'admin',
  )
}

/** CitrineOS creates a Station when it first connects; the Operator then puts it at a Location. */
async function putStationsAtLocation() {
  await hasura(
    `mutation {
      update_ChargingStations(
        where: {}
        _set: {locationId: 1}
      ) { affected_rows }
    }`,
    'admin',
  )
}

const INTROSPECTION_QUERY = `query IntrospectionQuery {
  __schema {
    queryType { name }
    mutationType { name }
    subscriptionType { name }
    types { ...FullType }
  }
}
fragment FullType on __Type {
  kind
  name
  fields(includeDeprecated: true) {
    name
    args { ...InputValue }
    type { ...TypeRef }
    isDeprecated
  }
  inputFields { ...InputValue }
  interfaces { ...TypeRef }
  enumValues(includeDeprecated: true) { name isDeprecated }
  possibleTypes { ...TypeRef }
}
fragment InputValue on __InputValue {
  name
  type { ...TypeRef }
  defaultValue
}
fragment TypeRef on __Type {
  kind
  name
  ofType { kind name ofType { kind name ofType { kind name ofType { kind name } } } }
}`

type TypeRef = { kind: string; name: string | null; ofType?: TypeRef | null }
type Introspection = {
  __schema: { types: { name: string; fields: { name: string; type: TypeRef }[] | null }[] }
}

/**
 * Every column of a table, read off the introspection result, so that the
 * fixtures hold all Hasura offers the role and not a guess at what the
 * adapter will want.
 */
function columnsOf(introspection: Introspection, table: string): string {
  const type = introspection.__schema.types.find((candidate) => candidate.name === table)
  if (!type?.fields) throw new Error(`Hasura does not offer the table ${table}`)
  const isColumn = (ref: TypeRef): boolean =>
    ref.kind === 'SCALAR' || (ref.kind === 'NON_NULL' && !!ref.ofType && isColumn(ref.ofType))
  return type.fields
    .filter((field) => isColumn(field.type))
    .map((field) => field.name)
    .join(' ')
}

/** The queries behind the response fixtures: everything spec section 3.3 names. */
function fixtureQueries(introspection: Introspection): Record<string, string> {
  const columns = (table: string) => columnsOf(introspection, table)
  return {
    transactions: `{
  Transactions(order_by: {id: asc}) {
    ${columns('Transactions')}
    StartTransaction { ${columns('StartTransactions')} }
    StopTransaction { ${columns('StopTransactions')} }
    TransactionEvents(order_by: {seqNo: asc}) { ${columns('TransactionEvents')} }
    MeterValues(order_by: [{timestamp: asc}, {id: asc}]) { ${columns('MeterValues')} }
  }
}`,
    authorizations: `{
  Authorizations(order_by: {id: asc}) { ${columns('Authorizations')} }
}`,
    stations: `{
  ChargingStations(order_by: {id: asc}) {
    ${columns('ChargingStations')}
    Evses(order_by: {id: asc}) {
      ${columns('Evses')}
      Connectors(order_by: {id: asc}) { ${columns('Connectors')} }
    }
  }
}`,
    locations: `{
  Locations(order_by: {id: asc}) { ${columns('Locations')} }
}`,
    // CitrineOS's log of every OCPP message. Section 3.3 does not name it, but
    // it is the only place that holds the token of a Transaction started
    // without an Authorization (UA-1).
    'ocpp-messages': `{
  OCPPMessages(order_by: {id: asc}) { ${columns('OCPPMessages')} }
}`,
    // What CitrineOS stored of a start it refused: records that belong to no
    // Transaction and so do not show in the Transactions above.
    'records-without-transaction': `{
  StartTransactions(where: {transactionDatabaseId: {_is_null: true}}, order_by: {id: asc}) { ${columns('StartTransactions')} }
  StopTransactions(where: {transactionDatabaseId: {_is_null: true}}, order_by: {id: asc}) { ${columns('StopTransactions')} }
  MeterValues(where: {transactionDatabaseId: {_is_null: true}}, order_by: {id: asc}) { ${columns('MeterValues')} }
}`,
  }
}

/** CitrineOS stores part of what a Station sends after it has answered; wait until nothing moves any more. */
async function untilCitrineosHasStoredEverything() {
  const snapshot = async () =>
    JSON.stringify(
      await hasura(
        `{
          Transactions_aggregate { aggregate { count } }
          MeterValues_aggregate { aggregate { count } }
          TransactionEvents_aggregate { aggregate { count } }
          StopTransactions_aggregate { aggregate { count } }
          OCPPMessages_aggregate { aggregate { count } }
          Transactions(order_by: {id: asc}) { isActive totalKwh updatedAt }
        }`,
        'admin',
      ),
    )
  let last = await snapshot()
  let quietReads = 0
  for (let reads = 0; quietReads < 3; reads++) {
    if (reads === 60) throw new Error('CitrineOS did not come to rest within a minute')
    await new Promise((resolve) => setTimeout(resolve, 1000))
    const now = await snapshot()
    quietReads = now === last ? quietReads + 1 : 0
    last = now
  }
}

/**
 * CitrineOS's log of OCPP messages now and then misses a row: about one
 * capture in six lacked one answer. Such a capture is not written, so that
 * the fixtures are the same from run to run.
 */
function assertEveryCallWasLoggedWithItsAnswer(log: GraphqlResponse | undefined) {
  const messages = (log?.data?.OCPPMessages ?? []) as { type: number; correlationId: string }[]
  const CALL = 2
  const answered = new Set(messages.filter((m) => m.type !== CALL).map((m) => m.correlationId))
  const unanswered = messages.filter((m) => m.type === CALL && !answered.has(m.correlationId))
  if (messages.length === 0) {
    throw new Error("CitrineOS's log of OCPP messages is empty. Nothing was written.")
  }
  if (unanswered.length > 0) {
    throw new Error(
      `CitrineOS's log of OCPP messages is incomplete (no answer logged for ${unanswered
        .map((m) => m.correlationId)
        .join(', ')}). Nothing was written; run the capture again.`,
    )
  }
}

function writeFixture(name: string, content: unknown, layout: 'indented' | 'on one line') {
  const json = JSON.stringify(content, null, layout === 'indented' ? 2 : undefined)
  writeFileSync(path.join(fixtureFolder, `${name}.json`), `${json}\n`)
}

const keep = process.argv.includes('--keep')
// A stack left over from an earlier run would mix its data into the fixtures.
compose('down', '--volumes')
try {
  compose('up', '--detach', '--wait')

  await createLocationAndAuthorizations()
  await playScenarios({
    ocppUrl: `ws://127.0.0.1:${OCPP_PORT}`,
    // The last simulated message is stamped 210 minutes after the first start.
    firstStart: new Date(Date.now() - 4 * 60 * 60_000),
    afterBoot: putStationsAtLocation,
  })
  await untilCitrineosHasStoredEverything()

  const introspection = await hasura(INTROSPECTION_QUERY, 'user')
  const responses: Record<string, { query: string; response: GraphqlResponse }> = {}
  for (const [name, query] of Object.entries(fixtureQueries(introspection.data as Introspection))) {
    responses[name] = { query, response: await hasura(query, 'user') }
  }
  assertEveryCallWasLoggedWithItsAnswer(responses['ocpp-messages']?.response)

  rmSync(fixtureFolder, { recursive: true, force: true })
  mkdirSync(fixtureFolder, { recursive: true })
  // The whole schema is some megabytes; on one line it stays out of the way.
  writeFixture(
    'introspection',
    { query: INTROSPECTION_QUERY, response: introspection },
    'on one line',
  )
  for (const [name, fixture] of Object.entries(responses)) writeFixture(name, fixture, 'indented')
  console.log(`Fixtures for CitrineOS ${CITRINEOS_VERSION} written to ${fixtureFolder}`)
} finally {
  if (!keep) compose('down', '--volumes')
}
