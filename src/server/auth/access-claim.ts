import type { AccessClaim } from '../config.ts'

/**
 * Whether ID token claims carry the configured access claim value.
 *
 * The claim is looked up by its name; a name with dots that is not itself a
 * claim is followed as a path into nested claims (`realm_access.roles`). The
 * claim matches when it equals the value or is a list that contains it.
 */
export function carriesAccessClaim(
  claims: Record<string, unknown>,
  required: AccessClaim,
): boolean {
  const claim = required.name in claims ? claims[required.name] : follow(claims, required.name)
  const values = Array.isArray(claim) ? claim : [claim]
  return values.some((value) => isScalar(value) && String(value) === required.value)
}

function follow(claims: Record<string, unknown>, path: string): unknown {
  let current: unknown = claims
  for (const key of path.split('.')) {
    if (typeof current !== 'object' || current === null || !Object.hasOwn(current, key)) {
      return undefined
    }
    current = (current as Record<string, unknown>)[key]
  }
  return current
}

const isScalar = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
