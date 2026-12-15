import { buildClientSchema, execute, type IntrospectionQuery, parse, validate } from 'graphql'
import type { GraphqlTransport } from '../../src/server/citrineos/adapter.ts'
import { loadCitrineosFixture } from './citrineos-fixtures.ts'

type Row = Record<string, unknown>
type Tables = Record<
  | 'Transactions'
  | 'Authorizations'
  | 'ChargingStations'
  | 'Evses'
  | 'Connectors'
  | 'Locations'
  | 'OCPPMessages',
  Row[]
>

/** The rows the capture recorded, by table. */
export function recordedTables(version: string): Tables {
  const rows = (fixture: string, table: string) =>
    structuredClone(loadCitrineosFixture(version, fixture).response.data[table]) as Row[]
  // The capture recorded them nested below their Stations.
  const evses = rows('stations', 'ChargingStations').flatMap((station) => station.Evses as Row[])
  return {
    Transactions: rows('transactions', 'Transactions'),
    Authorizations: rows('authorizations', 'Authorizations'),
    ChargingStations: rows('stations', 'ChargingStations'),
    Evses: evses,
    Connectors: evses.flatMap((evse) => evse.Connectors as Row[]),
    Locations: rows('locations', 'Locations'),
    OCPPMessages: rows('ocpp-messages', 'OCPPMessages'),
  }
}

/**
 * The given rows as they would be had CitrineOS no meter values for its OCPP
 * 2.0.1 Transactions: no energy register values, so no readings (UA-2). The
 * rows are changed in place and returned.
 */
export function withoutRegisterValues(tables: Tables): Tables {
  for (const row of tables.Transactions) {
    if (row.StartTransaction === null) row.MeterValues = []
  }
  return tables
}

/** The introspection result the capture recorded: the schema of that CitrineOS version. */
export function recordedIntrospection(version: string): IntrospectionQuery {
  return structuredClone(
    loadCitrineosFixture(version, 'introspection').response.data,
  ) as unknown as IntrospectionQuery
}

/** The given schema as it would be had CitrineOS dropped a field, or a table from `query_root`. */
export function withoutField(
  introspection: IntrospectionQuery,
  type: string,
  field: string,
): IntrospectionQuery {
  const altered = structuredClone(introspection) as unknown as {
    __schema: { types: { name: string; fields?: { name: string }[] | null }[] }
  }
  const found = altered.__schema.types.find((candidate) => candidate.name === type)
  if (!found?.fields?.some((candidate) => candidate.name === field)) {
    throw new Error(`the schema has no ${type}.${field}`)
  }
  found.fields = found.fields.filter((candidate) => candidate.name !== field)
  return altered as unknown as IntrospectionQuery
}

/**
 * Stands in for the Hasura of a recorded CitrineOS version: it checks each
 * query against the recorded introspection result, as Hasura would, and
 * answers it from the given rows (by default the recorded ones). Of Hasura's
 * filters it knows `where: {column: {_eq: value}}`, `_has_key` on a JSON
 * column and `order_by` on columns; a query that needs more fails. An altered introspection result makes it the
 * Hasura of a CitrineOS whose schema has moved on.
 */
export function fakeHasura(
  version: string,
  tables: Tables = recordedTables(version),
  introspection: IntrospectionQuery = recordedIntrospection(version),
) {
  const schema = buildClientSchema(introspection)
  /** Every query received, oldest first. */
  const queries: string[] = []

  /** The `id` of every row the latest query got of a table. */
  const answered = new Map<string, unknown[]>()

  const matches: Record<string, (value: unknown, operand: unknown) => boolean> = {
    _eq: (value, operand) => value === operand,
    _has_key: (value, operand) =>
      typeof value === 'object' && value !== null && Object.hasOwn(value, operand as string),
  }

  const table = (name: string, rows: Row[]) => (args: { where?: Row; order_by?: Row | Row[] }) => {
    const { where = {}, order_by: orderBy = [], ...others } = args
    if (Object.keys(others).length > 0) {
      throw new Error(`the fake Hasura does not know ${Object.keys(others).join(', ')}`)
    }
    let found = rows
    for (const [column, condition] of Object.entries(where)) {
      const [[operator, operand] = [], ...more] = Object.entries(condition as Row)
      const match = operator === undefined ? undefined : matches[operator]
      if (!match || more.length > 0) {
        throw new Error(
          `the fake Hasura filters with one of ${Object.keys(matches).join(', ')}, not ${Object.keys(condition as Row).join(', ')}`,
        )
      }
      found = found.filter((row) => match(row[column], operand))
    }
    answered.set(
      name,
      found.map((row) => row.id),
    )
    const order = [orderBy].flat().flatMap((entry) => Object.entries(entry))
    return [...found].sort((a, b) => {
      for (const [column, direction] of order) {
        const [x, y] = [a[column] as number | string, b[column] as number | string]
        if (x !== y) return (x < y ? -1 : 1) * (direction === 'desc' ? -1 : 1)
      }
      return 0
    })
  }

  const transport: GraphqlTransport = async (query) => {
    queries.push(query)
    const document = parse(query)
    const problems = validate(schema, document)
    if (problems.length > 0) return { errors: problems.map(({ message }) => ({ message })) }
    const rootValue = Object.fromEntries(
      Object.entries(tables).map(([name, rows]) => [name, table(name, rows)]),
    )
    const result = await execute({ schema, document, rootValue })
    return JSON.parse(JSON.stringify(result))
  }

  return {
    transport,
    queries,
    tables,
    /** The `id` of every row the latest query of a table found, before ordering. */
    answered: (name: keyof Tables) => answered.get(name) ?? [],
  }
}
