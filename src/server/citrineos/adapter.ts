import * as oidc from 'openid-client'
import { z } from 'zod'
import { registerReadings } from './register-readings.ts'

/**
 * The one place that talks to CitrineOS (ADR 0007). It reads through
 * CitrineOS's Hasura GraphQL API and it only reads: the Hasura role it is
 * given could write, so this folder holds GraphQL queries and nothing else,
 * and a test fails the build if that changes.
 */

/** Sends one GraphQL document to Hasura and returns the answer as it came. */
export type GraphqlTransport = (query: string) => Promise<{ data?: unknown; errors?: unknown }>

/** What the sync copies; nothing else of CitrineOS reaches the rest of the service. */
export type CitrineosSnapshot = {
  transactions: CitrineosTransaction[]
  authorizations: CitrineosAuthorization[]
  stations: CitrineosStation[]
}

/** A Transaction CitrineOS marks finished, with the fields of the copy (spec section 2.8). */
export type CitrineosTransaction = {
  citrineosId: number
  /** The id the Station or CitrineOS gave the Transaction in OCPP. */
  transactionId: string
  citrineosStationId: number | null
  citrineosAuthorizationId: number | null
  rawToken: string | null
  startedAt: Date
  endedAt: Date | null
  /** Whole Wh as the Station reported them; missing when they cannot be determined. */
  meterStartWh: number | null
  meterStopWh: number | null
  /** CitrineOS's own total, a cross-check only. */
  totalKwh: number | null
  stopReason: string | null
  stationName: string | null
  evse: CitrineosEvse | null
  location: CitrineosLocation | null
}

/** The EVSE of a Station at which a Transaction took place. */
export type CitrineosEvse = {
  citrineosId: number
  /** Its public EVSE ID, such as `DE*821*E4050*1`; absent where CitrineOS holds none of that form. */
  evseId: string | null
  /** Its number at the Station; absent where the Station has only one EVSE. */
  number: number | null
}

export type CitrineosLocation = {
  name: string | null
  street: string | null
  postalCode: string | null
  city: string | null
  country: string | null
}

export type CitrineosAuthorization = {
  citrineosId: number
  tokenValue: string
  tokenType: string | null
  status: string | null
  /** The name CitrineOS holds for the Authorization, where it holds one. */
  citrineosName: string | null
}

export type CitrineosStation = {
  citrineosId: number
  name: string
  protocol: string | null
}

export type CitrineosReader = {
  /**
   * What the adapter reads and CitrineOS's schema does not have, found by
   * introspection: a table as `Transactions`, a field as
   * `Transactions.stoppedReason`. Empty when everything is there.
   */
  missingFromSchema(): Promise<string[]>
  read(): Promise<CitrineosSnapshot>
}

/** The fields read of a table; a nested entry is a related table and its fields. */
type Selection = { [field: string]: true | Selection }

/**
 * Every table and field the adapter reads: the one source of the queries and
 * of the schema check. `Transactions.meterStart` is not read:
 * CitrineOS keeps it in kWh, while the start and stop records and the meter
 * values hold the Station's readings in the unit the Station sent.
 * `timeSpentCharging`, CitrineOS tariffs and `totalCost` are not read either.
 */
const selections: Record<string, Selection> = {
  Transactions: {
    id: true,
    transactionId: true,
    stationId: true,
    locationId: true,
    authorizationId: true,
    evseId: true,
    connectorId: true,
    startTime: true,
    endTime: true,
    totalKwh: true,
    stoppedReason: true,
    StartTransaction: { meterStart: true },
    StopTransaction: { meterStop: true, idTokenValue: true },
    // The readings of an OCPP 2.0.1 Transaction (UA-2).
    MeterValues: { timestamp: true, transactionEventId: true, sampledValue: true },
  },
  Authorizations: {
    id: true,
    idToken: true,
    idTokenType: true,
    status: true,
    additionalInfo: true,
  },
  ChargingStations: { id: true, ocppConnectionName: true, protocol: true },
  // `evseTypeId` is the number of the EVSE in OCPP 2.0.1, `evseId` its public EVSE ID.
  Evses: { id: true, stationId: true, evseTypeId: true, evseId: true },
  // `connectorId` is the number of the connector in OCPP 1.6.
  Connectors: { id: true, connectorId: true },
  Locations: { id: true, name: true, address: true, postalCode: true, city: true, country: true },
  // CitrineOS's log of OCPP messages: the only place that holds the token of a
  // Transaction started with a token unknown to CitrineOS (UA-1).
  OCPPMessages: { id: true, stationId: true, payload: true },
}

/** The tables of the snapshot; the log of OCPP messages is asked on its own, and only when needed. */
const snapshotTables = [
  'Transactions',
  'Authorizations',
  'ChargingStations',
  'Evses',
  'Connectors',
  'Locations',
]

/**
 * What narrows a table, and the fields only the filter reads. Only finished
 * Transactions are read. Of the log only the `TransactionEvent` messages of
 * Stations that carry a token: those of a start, an end, or an authorization
 * in between.
 */
const filters: Record<string, { fields: string[]; argument: string }> = {
  Transactions: { fields: ['isActive'], argument: 'where: {isActive: {_eq: false}}, ' },
  OCPPMessages: {
    fields: ['origin', 'action'],
    argument:
      'where: {origin: {_eq: "cs"}, action: {_eq: "TransactionEvent"}, payload: {_has_key: "idToken"}}, ',
  },
}

function graphqlOf(selection: Selection): string {
  return Object.entries(selection)
    .map(([field, nested]) => (nested === true ? field : `${field} { ${graphqlOf(nested)} }`))
    .join(' ')
}

function queryOf(name: string, tables: string[]): string {
  return `query ${name} {
${tables
  .map(
    (table) =>
      `  ${table}(${filters[table]?.argument ?? ''}order_by: {id: asc}) { ${graphqlOf(selections[table] ?? {})} }`,
  )
  .join('\n')}
}`
}

/** Every GraphQL document the adapter sends. */
export const citrineosQueries = {
  snapshot: queryOf('BillingSnapshot', snapshotTables),
  /** The messages of Stations that carry a token, the oldest first. */
  rawTokens: queryOf('BillingRawTokens', ['OCPPMessages']),
  /** The types of the schema with their fields, and for each field the type it leads to. */
  schema: `query BillingSchemaCheck {
  __schema {
    queryType { name }
    types { name fields { name type { name ofType { name ofType { name ofType { name } } } } } }
  }
}`,
} as const

type TypeReference = { name?: string | null; ofType?: TypeReference | null }

const schemaShape = z.object({
  __schema: z.object({
    queryType: z.object({ name: z.string() }),
    types: z.array(
      z.object({
        name: z.string(),
        fields: z.array(z.object({ name: z.string(), type: z.custom<TypeReference>() })).nullish(),
      }),
    ),
  }),
})

/** The named type behind the list and non-null wrappers of a field. */
function namedTypeOf(reference: TypeReference | null | undefined): string | undefined {
  if (!reference) return undefined
  return reference.name ?? namedTypeOf(reference.ofType)
}

/** Hasura sends `numeric` columns as numbers, or as text when it is configured to. */
const numeric = z.union([z.number(), z.string().transform(Number)]).nullable()
const text = z.string().nullable()
const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value))

const snapshotShape = z.object({
  Transactions: z.array(
    z.object({
      id: z.number(),
      transactionId: z.string(),
      stationId: z.number().nullable(),
      locationId: z.number().nullable(),
      authorizationId: z.number().nullable(),
      evseId: z.number().nullable(),
      connectorId: z.number().nullable(),
      startTime: instant,
      endTime: instant.nullable(),
      totalKwh: numeric,
      stoppedReason: text,
      StartTransaction: z.object({ meterStart: z.number() }).nullable(),
      StopTransaction: z.object({ meterStop: z.number(), idTokenValue: text }).nullable(),
      MeterValues: z.array(
        z.object({
          timestamp: instant.nullable(),
          transactionEventId: z.number().nullable(),
          sampledValue: z.unknown(),
        }),
      ),
    }),
  ),
  Authorizations: z.array(
    z.object({
      id: z.number(),
      idToken: z.string(),
      idTokenType: text,
      status: text,
      additionalInfo: z.unknown(),
    }),
  ),
  ChargingStations: z.array(
    z.object({
      id: z.number(),
      ocppConnectionName: z.string(),
      protocol: text,
    }),
  ),
  Evses: z.array(
    z.object({
      id: z.number(),
      stationId: z.number(),
      evseTypeId: z.number().nullable(),
      evseId: text,
    }),
  ),
  Connectors: z.array(
    z.object({
      id: z.number(),
      connectorId: z.number().nullable(),
    }),
  ),
  Locations: z.array(
    z.object({
      id: z.number(),
      name: text,
      address: text,
      postalCode: text,
      city: text,
      country: text,
    }),
  ),
})

const rawTokensShape = z.object({
  OCPPMessages: z.array(z.object({ stationId: z.number().nullable(), payload: z.unknown() })),
})

/**
 * What a `TransactionEvent` message says about the token: the Transaction it
 * belongs to and the token the Station sent. Nothing when the message is not
 * of that form: the log is read for what it holds, not relied on.
 */
const tokenOfMessage = z.object({
  idToken: z.object({ idToken: z.string().min(1) }),
  transactionInfo: z.object({ transactionId: z.string() }),
})

export function citrineosAdapter(transport: GraphqlTransport): CitrineosReader {
  const ask = async <T>(query: string, shape: z.ZodType<T>): Promise<T> => {
    const answer = await transport(query)
    if (answer.errors) {
      throw new Error(`CitrineOS refused the query: ${JSON.stringify(answer.errors)}`)
    }
    const parsed = shape.safeParse(answer.data)
    if (!parsed.success) {
      throw new Error(
        `CitrineOS answered in a shape the adapter does not read: ${z.prettifyError(parsed.error)}`,
      )
    }
    return parsed.data
  }

  return {
    async missingFromSchema() {
      const { __schema: schema } = await ask(citrineosQueries.schema, schemaShape)
      const fieldsOf = (type: string | undefined) =>
        schema.types.find((candidate) => candidate.name === type)?.fields ?? []
      const missing: string[] = []
      const check = (type: string | undefined, selection: Selection, path: string[]) => {
        const fields = fieldsOf(type)
        for (const [name, nested] of Object.entries(selection)) {
          const field = fields.find((candidate) => candidate.name === name)
          if (!field) missing.push([...path, name].join('.'))
          else if (nested !== true) check(namedTypeOf(field.type), nested, [...path, name])
        }
      }
      // The root is checked like a table: its fields are the tables.
      const root = Object.fromEntries(
        Object.entries(selections).map(([table, selection]) => {
          const filter = filters[table]
          const filtering = Object.fromEntries((filter?.fields ?? []).map((field) => [field, true]))
          return [table, { ...selection, ...filtering } as Selection]
        }),
      )
      check(schema.queryType.name, root, [])
      return missing
    },

    async read() {
      const { Transactions, Authorizations, ChargingStations, Evses, Connectors, Locations } =
        await ask(citrineosQueries.snapshot, snapshotShape)
      const stations = new Map(ChargingStations.map((station) => [station.id, station]))
      const evseOf = evsesOf(Evses, Connectors)
      const locations = new Map(Locations.map((location) => [location.id, location]))

      // The token of a Transaction without an Authorization is on none of its records
      // (UA-1). The log is asked only when such a Transaction is there, and what it
      // no longer holds stays unknown.
      const sentTokens = new Map<string, string>()
      const keyOf = (stationId: number | null, transactionId: string) =>
        JSON.stringify([stationId, transactionId])
      const tokenUnknown = (row: (typeof Transactions)[number]) =>
        row.authorizationId === null && !row.StopTransaction?.idTokenValue
      if (Transactions.some(tokenUnknown)) {
        const { OCPPMessages } = await ask(citrineosQueries.rawTokens, rawTokensShape)
        for (const message of OCPPMessages) {
          const said = tokenOfMessage.safeParse(message.payload)
          if (!said.success) continue
          const key = keyOf(message.stationId, said.data.transactionInfo.transactionId)
          // The first token a Station sent for a Transaction is the one that started it.
          if (!sentTokens.has(key)) sentTokens.set(key, said.data.idToken.idToken)
        }
      }

      return {
        transactions: Transactions.map((row) => {
          const station = row.stationId === null ? undefined : stations.get(row.stationId)
          const location = row.locationId === null ? undefined : locations.get(row.locationId)
          // The records of the Transaction itself say where its readings are, never the
          // protocol of its Station: that is what the Station speaks now, and it may have
          // been upgraded or deleted since.
          // OCPP 1.6: the readings are on the Station's start and stop records.
          // OCPP 2.0.1: they are the first and the last energy register value among the
          // meter values the Station sent with the events of the Transaction. The meter
          // values of an OCPP 1.6 Transaction came with no event: they are samples in
          // between and never its readings.
          const readings =
            row.StartTransaction || row.StopTransaction
              ? {
                  meterStartWh: wholeWh(row.StartTransaction?.meterStart),
                  meterStopWh: wholeWh(row.StopTransaction?.meterStop),
                }
              : registerReadings(row.MeterValues.filter((sent) => sent.transactionEventId !== null))
          return {
            citrineosId: row.id,
            transactionId: row.transactionId,
            citrineosStationId: row.stationId,
            citrineosAuthorizationId: row.authorizationId,
            rawToken:
              row.StopTransaction?.idTokenValue ??
              (tokenUnknown(row) && row.stationId !== null
                ? (sentTokens.get(keyOf(row.stationId, row.transactionId)) ?? null)
                : null),
            startedAt: row.startTime,
            endedAt: row.endTime,
            meterStartWh: readings.meterStartWh,
            meterStopWh: readings.meterStopWh,
            totalKwh: row.totalKwh,
            stopReason: row.stoppedReason,
            stationName: station?.ocppConnectionName ?? null,
            evse: evseOf(row),
            location: location
              ? {
                  name: location.name,
                  street: location.address,
                  postalCode: location.postalCode,
                  city: location.city,
                  country: location.country,
                }
              : null,
          }
        }),
        authorizations: Authorizations.map((row) => ({
          citrineosId: row.id,
          tokenValue: row.idToken,
          tokenType: row.idTokenType,
          status: row.status,
          citrineosName: citrineosNameIn(row.additionalInfo),
        })),
        stations: ChargingStations.map((row) => ({
          citrineosId: row.id,
          name: row.ocppConnectionName,
          protocol: row.protocol,
        })),
      }
    },
  }
}

/**
 * A public EVSE ID (eMI3): country, operator, `E` and the rest, with or
 * without the separators. CitrineOS takes any text for it, and the live
 * instance was seen to hold a UUID, which says nothing to a Customer.
 */
const PUBLIC_EVSE_ID = /^[A-Z]{2}\*?[A-Z0-9]{3}\*?E[A-Z0-9][A-Z0-9*]{0,30}$/i

/**
 * Finds the EVSE of a Transaction. Its number is that of the connector in
 * OCPP 1.6, which knows no EVSE: whatever EVSE number CitrineOS holds there
 * was typed in by hand, and the live instance was seen to hold 0. In OCPP
 * 2.0.1 it is the number of the EVSE. Which of the two applies follows from
 * the records of the Transaction, like its readings.
 */
function evsesOf(
  evses: z.infer<typeof snapshotShape>['Evses'],
  connectors: z.infer<typeof snapshotShape>['Connectors'],
) {
  const byId = new Map(evses.map((evse) => [evse.id, evse]))
  const connectorById = new Map(connectors.map((connector) => [connector.id, connector]))
  const atStation = Map.groupBy(evses, (evse) => evse.stationId)

  return (row: z.infer<typeof snapshotShape>['Transactions'][number]): CitrineosEvse | null => {
    const evse = row.evseId === null ? undefined : byId.get(row.evseId)
    if (!evse) return null
    const connector = row.connectorId === null ? undefined : connectorById.get(row.connectorId)
    const publicId = evse.evseId?.trim() ?? ''
    const oneOfSeveral = (atStation.get(evse.stationId)?.length ?? 0) > 1
    const number =
      row.StartTransaction || row.StopTransaction ? connector?.connectorId : evse.evseTypeId
    return {
      citrineosId: evse.id,
      evseId: PUBLIC_EVSE_ID.test(publicId) ? publicId : null,
      number: oneOfSeveral ? (number ?? null) : null,
    }
  }
}

/** A reading as the Station reported it: a whole number of Wh, or missing. */
function wholeWh(value: number | undefined): number | null {
  return typeof value === 'number' && Number.isInteger(value) ? value : null
}

/**
 * CitrineOS has no name column. By convention the name is an entry of type
 * `name` in the `additionalInfo` list: the first that is not blank, trimmed.
 * Anything else counts as no CitrineOS name (spec section 3.3).
 */
function citrineosNameIn(additionalInfo: unknown): string | null {
  if (!Array.isArray(additionalInfo)) return null
  for (const entry of additionalInfo) {
    if (entry?.type !== 'name' || typeof entry.additionalIdToken !== 'string') continue
    const name = entry.additionalIdToken.trim()
    if (name !== '') return name
  }
  return null
}

export type HasuraAccess = {
  hasuraUrl: string
  /** The issuer of the service client's tokens. */
  issuerUrl: string
  clientId: string
  clientSecret: string
}

/** Seconds before its expiry from which a token is no longer used. */
const TOKEN_MARGIN_SECONDS = 30

/** How long Hasura may take to answer one query. */
const HASURA_TIMEOUT_MS = 60_000

/**
 * The transport to a real Hasura. It authenticates as the service's own OIDC
 * client (client-credentials grant), never with a User's token, and keeps the
 * access token until shortly before it expires.
 */
export function hasuraTransport(access: HasuraAccess): GraphqlTransport {
  // A provider or Hasura reached by service name inside a Docker network is plain HTTP.
  const insecure = access.issuerUrl.startsWith('http:')
    ? { execute: [oidc.allowInsecureRequests] }
    : undefined
  let provider: Promise<oidc.Configuration> | undefined
  let token: { value: string; validUntil: number } | undefined

  const accessToken = async () => {
    if (token && Date.now() < token.validUntil) return token.value
    provider ??= oidc
      .discovery(
        new URL(access.issuerUrl),
        access.clientId,
        access.clientSecret,
        undefined,
        insecure,
      )
      .catch((error) => {
        provider = undefined
        throw error
      })
    const granted = await oidc.clientCredentialsGrant(await provider)
    const lifetime = (granted.expires_in ?? 60) - TOKEN_MARGIN_SECONDS
    token = { value: granted.access_token, validUntil: Date.now() + lifetime * 1000 }
    return token.value
  }

  return async (query) => {
    const response = await fetch(access.hasuraUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${await accessToken()}`,
      },
      body: JSON.stringify({ query }),
      // A sync holds its lock while it waits: a Hasura that never answers must not hold it for good.
      signal: AbortSignal.timeout(HASURA_TIMEOUT_MS),
    })
    if (!response.ok) {
      if (response.status === 401) token = undefined
      throw new Error(`CitrineOS's Hasura answered with status ${response.status}`)
    }
    return (await response.json()) as { data?: unknown; errors?: unknown }
  }
}
