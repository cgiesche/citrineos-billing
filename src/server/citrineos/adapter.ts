import * as oidc from 'openid-client'
import { z } from 'zod'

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
  meterSerialNumber: string | null
  location: CitrineosLocation | null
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
  meterSerialNumber: string | null
}

export type CitrineosReader = { read(): Promise<CitrineosSnapshot> }

/**
 * Every GraphQL document the adapter sends. `Transactions.meterStart` is not
 * read: CitrineOS keeps it in kWh, while the start and stop records hold the
 * Station's readings in Wh. `timeSpentCharging`, CitrineOS tariffs and
 * `totalCost` are not read either.
 */
export const citrineosQueries = {
  snapshot: `query BillingSnapshot {
  Transactions(where: {isActive: {_eq: false}}, order_by: {id: asc}) {
    id transactionId stationId locationId authorizationId startTime endTime totalKwh stoppedReason
    StartTransaction { meterStart }
    StopTransaction { meterStop idTokenValue }
  }
  Authorizations(order_by: {id: asc}) { id idToken idTokenType status additionalInfo }
  ChargingStations(order_by: {id: asc}) { id ocppConnectionName protocol meterSerialNumber }
  Locations(order_by: {id: asc}) { id name address postalCode city country }
}`,
} as const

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
      startTime: instant,
      endTime: instant.nullable(),
      totalKwh: numeric,
      stoppedReason: text,
      StartTransaction: z.object({ meterStart: z.number() }).nullable(),
      StopTransaction: z.object({ meterStop: z.number(), idTokenValue: text }).nullable(),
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
      meterSerialNumber: text,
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

const OCPP_1_6 = 'ocpp1.6'

export function citrineosAdapter(transport: GraphqlTransport): CitrineosReader {
  return {
    async read() {
      const answer = await transport(citrineosQueries.snapshot)
      if (answer.errors) {
        throw new Error(`CitrineOS refused the query: ${JSON.stringify(answer.errors)}`)
      }
      const parsed = snapshotShape.safeParse(answer.data)
      if (!parsed.success) {
        throw new Error(
          `CitrineOS answered in a shape the adapter does not read: ${z.prettifyError(parsed.error)}`,
        )
      }
      const { Transactions, Authorizations, ChargingStations, Locations } = parsed.data
      const stations = new Map(ChargingStations.map((station) => [station.id, station]))
      const locations = new Map(Locations.map((location) => [location.id, location]))

      return {
        transactions: Transactions.map((row) => {
          const station = row.stationId === null ? undefined : stations.get(row.stationId)
          const location = row.locationId === null ? undefined : locations.get(row.locationId)
          // OCPP 1.6: the readings are on the Station's start and stop records. Those of
          // OCPP 2.0.1 come from its meter values, which this adapter does not read yet.
          // CitrineOS blanks the Station of a Transaction when the Station is deleted;
          // a start record then still says that it was an OCPP 1.6 one.
          const hasStartAndStopRecords = station
            ? station.protocol === OCPP_1_6
            : row.StartTransaction != null
          return {
            citrineosId: row.id,
            transactionId: row.transactionId,
            citrineosStationId: row.stationId,
            citrineosAuthorizationId: row.authorizationId,
            rawToken: row.StopTransaction?.idTokenValue ?? null,
            startedAt: row.startTime,
            endedAt: row.endTime,
            meterStartWh: hasStartAndStopRecords ? wholeWh(row.StartTransaction?.meterStart) : null,
            meterStopWh: hasStartAndStopRecords ? wholeWh(row.StopTransaction?.meterStop) : null,
            totalKwh: row.totalKwh,
            stopReason: row.stoppedReason,
            stationName: station?.ocppConnectionName ?? null,
            meterSerialNumber: station?.meterSerialNumber ?? null,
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
          meterSerialNumber: row.meterSerialNumber,
        })),
      }
    },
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
    })
    if (!response.ok) {
      if (response.status === 401) token = undefined
      throw new Error(`CitrineOS's Hasura answered with status ${response.status}`)
    }
    return (await response.json()) as { data?: unknown; errors?: unknown }
  }
}
