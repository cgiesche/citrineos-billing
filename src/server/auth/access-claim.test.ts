import { describe, expect, it } from 'vitest'
import { carriesAccessClaim } from './access-claim.ts'

const required = { name: 'groups', value: 'billing-users' }

describe('access claim', () => {
  it.each([
    ['a list that contains the value', { groups: ['staff', 'billing-users'] }, true],
    ['the value itself', { groups: 'billing-users' }, true],
    ['a list without the value', { groups: ['staff'] }, false],
    ['a longer value that only contains it', { groups: 'billing-users-readonly' }, false],
    ['no such claim', { roles: ['billing-users'] }, false],
    ['an empty claim', { groups: null }, false],
    ['an object instead of a value', { groups: { 'billing-users': true } }, false],
  ])('%s', (_, claims, expected) => {
    expect(carriesAccessClaim(claims, required)).toBe(expected)
  })

  it('compares numbers and booleans by their text', () => {
    expect(carriesAccessClaim({ billing: true }, { name: 'billing', value: 'true' })).toBe(true)
    expect(carriesAccessClaim({ level: 3 }, { name: 'level', value: '3' })).toBe(true)
  })

  it('follows a dotted name into nested claims', () => {
    const claims = { realm_access: { roles: ['offline_access', 'billing-users'] } }

    expect(carriesAccessClaim(claims, { name: 'realm_access.roles', value: 'billing-users' })).toBe(
      true,
    )
    expect(
      carriesAccessClaim(claims, { name: 'realm_access.groups', value: 'billing-users' }),
    ).toBe(false)
  })

  it('prefers a claim whose name itself contains dots', () => {
    const claims = { 'example.test/roles': ['billing-users'] }

    expect(carriesAccessClaim(claims, { name: 'example.test/roles', value: 'billing-users' })).toBe(
      true,
    )
  })
})
