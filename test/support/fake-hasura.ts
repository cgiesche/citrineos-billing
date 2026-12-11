import { buildClientSchema, execute, type IntrospectionQuery, parse, validate } from 'graphql'
import type { GraphqlTransport } from '../../src/server/citrineos/adapter.ts'
import { loadCitrineosFixture } from './citrineos-fixtures.ts'

type Row = Record<string, unknown>
type Tables = Record<'Transactions' | 'Authorizations' | 'ChargingStations' | 'Locations', Row[]>

/** The rows the capture recorded, by table. */
export function recordedTables(version: string): Tables {
  const rows = (fixture: string, table: string) =>
    structuredClone(loadCitrineosFixture(version, fixture).response.data[table]) as Row[]
  return {
    Transactions: rows('transactions', 'Transactions'),
    Authorizations: rows('authorizations', 'Authorizations'),
    ChargingStations: rows('stations', 'ChargingStations'),
    Locations: rows('locations', 'Locations'),
  }
}

/**
 * Stands in for the Hasura of a recorded CitrineOS version: it checks each
 * query against the recorded introspection result, as Hasura would, and
 * answers it from the given rows (by default the recorded ones). Of Hasura's
 * filters it knows `where: {column: {_eq: value}}` and `order_by` on columns;
 * a query that needs more fails.
 */
export function fakeHasura(version: string, tables: Tables = recordedTables(version)) {
  const introspection = loadCitrineosFixture(version, 'introspection').response
    .data as unknown as IntrospectionQuery
  const schema = buildClientSchema(introspection)
  /** Every query received, oldest first. */
  const queries: string[] = []

  const table = (rows: Row[]) => (args: { where?: Row; order_by?: Row | Row[] }) => {
    const { where = {}, order_by: orderBy = [], ...others } = args
    if (Object.keys(others).length > 0) {
      throw new Error(`the fake Hasura does not know ${Object.keys(others).join(', ')}`)
    }
    let found = rows
    for (const [column, condition] of Object.entries(where)) {
      const operators = Object.keys(condition as Row)
      if (operators.length !== 1 || operators[0] !== '_eq') {
        throw new Error(`the fake Hasura only filters with _eq, not ${operators.join(', ')}`)
      }
      found = found.filter((row) => row[column] === (condition as Row)._eq)
    }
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
      Object.entries(tables).map(([name, rows]) => [name, table(rows)]),
    )
    const result = await execute({ schema, document, rootValue })
    return JSON.parse(JSON.stringify(result))
  }

  return { transport, queries, tables }
}
