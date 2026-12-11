import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const fixtureRoot = path.join(import.meta.dirname, '..', 'fixtures', 'citrineos')

/** One recorded Hasura exchange: the query the capture sent and the answer of the test CitrineOS. */
export type CitrineosFixture = {
  query: string
  response: { data: Record<string, unknown>; errors?: unknown }
}

/** The CitrineOS versions fixtures were recorded for (spec section 15.5). */
export function recordedCitrineosVersions(): string[] {
  return readdirSync(fixtureRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
}

/** The names of the fixtures recorded for a version, e.g. `transactions`. */
export function citrineosFixtureNames(version: string): string[] {
  return readdirSync(path.join(fixtureRoot, version))
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.slice(0, -'.json'.length))
}

export function loadCitrineosFixture(version: string, name: string): CitrineosFixture {
  return JSON.parse(readFileSync(path.join(fixtureRoot, version, `${name}.json`), 'utf8'))
}
