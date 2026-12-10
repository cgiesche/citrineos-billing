import { describe, expect, it } from 'vitest'
import { loadConfig } from './config.ts'

const complete = {
  DATABASE_URL: 'postgres://billing:pw@db:5432/billing',
  PUBLIC_URL: 'https://billing.example.test',
  OIDC_ISSUER_URL: 'https://id.example.test/realms/main',
  OIDC_CLIENT_ID: 'billing',
  OIDC_CLIENT_SECRET: 'login-secret',
  ACCESS_CLAIM_NAME: 'groups',
  ACCESS_CLAIM_VALUE: 'billing-users',
  CITRINEOS_HASURA_URL: 'http://graphql-engine:8080/v1/graphql',
  CITRINEOS_CLIENT_ID: 'billing-service',
  CITRINEOS_CLIENT_SECRET: 'service-secret',
  TIME_ZONE: 'Europe/Berlin',
  JURISDICTION: 'DE',
}

const noFiles = (_path: string): string => {
  throw new Error('no such file')
}

describe('instance configuration', () => {
  it('accepts a complete environment and applies the defaults', () => {
    const result = loadConfig(complete, noFiles)

    expect(result).toEqual({
      ok: true,
      config: {
        port: 3000,
        logLevel: 'info',
        databaseUrl: 'postgres://billing:pw@db:5432/billing',
        publicUrl: 'https://billing.example.test',
        oidc: {
          issuerUrl: 'https://id.example.test/realms/main',
          clientId: 'billing',
          clientSecret: 'login-secret',
        },
        accessClaim: { name: 'groups', value: 'billing-users' },
        citrineos: {
          hasuraUrl: 'http://graphql-engine:8080/v1/graphql',
          clientId: 'billing-service',
          clientSecret: 'service-secret',
        },
        pollIntervalMinutes: 60,
        timeZone: 'Europe/Berlin',
        jurisdiction: 'DE',
        smtp: undefined,
      },
    })
  })

  const errorsOf = (env: Record<string, string | undefined>, readFile = noFiles) => {
    const result = loadConfig(env, readFile)
    return result.ok ? [] : result.errors
  }
  const without = (name: keyof typeof complete) => ({ ...complete, [name]: undefined })

  it.each([
    'DATABASE_URL',
    'PUBLIC_URL',
    'OIDC_ISSUER_URL',
    'OIDC_CLIENT_ID',
    'OIDC_CLIENT_SECRET',
    'CITRINEOS_HASURA_URL',
    'CITRINEOS_CLIENT_ID',
    'CITRINEOS_CLIENT_SECRET',
    'TIME_ZONE',
    'JURISDICTION',
  ] as const)('reports a missing %s with one error that names it', (name) => {
    const errors = errorsOf(without(name))

    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain(name)
    expect(errors[0]).toContain('missing')
  })

  it('treats an empty value as missing', () => {
    expect(errorsOf({ ...complete, OIDC_CLIENT_ID: '  ' })).toEqual([
      expect.stringContaining('OIDC_CLIENT_ID is missing'),
    ])
  })

  it('reports every problem at once, one error per value', () => {
    const errors = errorsOf({})

    expect(errors).toHaveLength(12)
    expect(new Set(errors).size).toBe(12)
  })

  it.each([
    ['DATABASE_URL', 'mysql://db/billing'],
    ['DATABASE_URL', 'not a url'],
    ['PUBLIC_URL', 'billing.example.test'],
    ['PUBLIC_URL', 'ftp://billing.example.test'],
    ['PUBLIC_URL', 'https://billing.example.test/sub/path'],
    ['PUBLIC_URL', 'https://billing.example.test?'],
    ['PUBLIC_URL', 'https://user:pw@billing.example.test'],
    ['PUBLIC_URL', 'http://billing.example.test'],
    ['DATABASE_URL', 'postgres://'],
    ['TIME_ZONE', '+01:00'],
    ['OIDC_ISSUER_URL', 'id.example.test'],
    ['CITRINEOS_HASURA_URL', '//graphql-engine'],
    ['TIME_ZONE', 'Europe/Atlantis'],
    ['POLL_INTERVAL_MINUTES', '0'],
    ['POLL_INTERVAL_MINUTES', 'hourly'],
    ['POLL_INTERVAL_MINUTES', '1.5'],
    ['PORT', '70000'],
    ['PORT', 'http'],
    ['LOG_LEVEL', 'chatty'],
  ])('reports a malformed %s (%s) with one error that names it', (name, value) => {
    const errors = errorsOf({ ...complete, [name]: value })

    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain(name)
  })

  it('never repeats a secret value in an error', () => {
    const errors = errorsOf({ ...complete, DATABASE_URL: 'mysql://billing:hunter2@db/billing' })

    expect(errors.join('\n')).not.toContain('hunter2')
  })

  it('reads the optional settings', () => {
    const result = loadConfig(
      { ...complete, PORT: '8080', LOG_LEVEL: 'debug', POLL_INTERVAL_MINUTES: '15' },
      noFiles,
    )

    expect(result).toMatchObject({
      ok: true,
      config: { port: 8080, logLevel: 'debug', pollIntervalMinutes: 15 },
    })
  })

  it('drops a trailing slash from the public URL', () => {
    const result = loadConfig({ ...complete, PUBLIC_URL: 'https://billing.example.test/' }, noFiles)

    expect(result).toMatchObject({ config: { publicUrl: 'https://billing.example.test' } })
  })

  it.each(['http://localhost:5173', 'http://127.0.0.1:3000', 'http://billing.localhost'])(
    'accepts the plain-HTTP public URL %s of a local machine',
    (value) => {
      expect(loadConfig({ ...complete, PUBLIC_URL: value }, noFiles)).toMatchObject({
        config: { publicUrl: value },
      })
    },
  )

  describe('Jurisdiction', () => {
    it.each(['FR', 'de', 'Germany'])('refuses %s: only DE exists', (value) => {
      expect(errorsOf({ ...complete, JURISDICTION: value })).toEqual([
        expect.stringMatching(/JURISDICTION.*DE/),
      ])
    })
  })

  describe('access claim', () => {
    it('refuses to start without the claim name', () => {
      expect(errorsOf(without('ACCESS_CLAIM_NAME'))).toEqual([
        expect.stringContaining('ACCESS_CLAIM_NAME is missing'),
      ])
    })

    it('refuses to start without the required claim value', () => {
      expect(errorsOf(without('ACCESS_CLAIM_VALUE'))).toEqual([
        expect.stringContaining('ACCESS_CLAIM_VALUE is missing'),
      ])
    })
  })

  describe('secrets from files', () => {
    const files: Record<string, string> = {
      '/run/secrets/db': 'postgres://billing:pw@db:5432/billing\n',
      '/run/secrets/login': 'login-secret\n',
      '/run/secrets/service': 'service-secret\n',
      '/run/secrets/smtp': 'mail-secret\n',
      '/run/secrets/empty': '\n',
    }
    const readFile = (path: string) => {
      const content = files[path]
      if (content === undefined) throw new Error('ENOENT')
      return content
    }

    it.each([
      ['DATABASE_URL', '/run/secrets/db', ['databaseUrl'], 'postgres://billing:pw@db:5432/billing'],
      ['OIDC_CLIENT_SECRET', '/run/secrets/login', ['oidc', 'clientSecret'], 'login-secret'],
      [
        'CITRINEOS_CLIENT_SECRET',
        '/run/secrets/service',
        ['citrineos', 'clientSecret'],
        'service-secret',
      ],
    ] as const)('reads %s from the file named by its _FILE variant', (name, path, at, expected) => {
      const result = loadConfig({ ...without(name), [`${name}_FILE`]: path }, readFile)

      expect(result.ok).toBe(true)
      let value: unknown = result.ok ? result.config : undefined
      for (const key of at) value = (value as Record<string, unknown>)[key]
      expect(value).toBe(expected)
    })

    it('reads the SMTP password from a file', () => {
      const result = loadConfig(
        {
          ...complete,
          SMTP_HOST: 'mail.example.test',
          SMTP_FROM: 'billing@example.test',
          SMTP_USER: 'billing',
          SMTP_PASSWORD_FILE: '/run/secrets/smtp',
        },
        readFile,
      )

      expect(result).toMatchObject({ config: { smtp: { password: 'mail-secret' } } })
    })

    it('reports a secret given both directly and as a file', () => {
      const errors = errorsOf(
        { ...complete, OIDC_CLIENT_SECRET_FILE: '/run/secrets/login' },
        readFile,
      )

      expect(errors).toEqual([expect.stringMatching(/OIDC_CLIENT_SECRET.*OIDC_CLIENT_SECRET_FILE/)])
    })

    it('reports a secret file that cannot be read', () => {
      const errors = errorsOf(
        { ...without('OIDC_CLIENT_SECRET'), OIDC_CLIENT_SECRET_FILE: '/run/secrets/gone' },
        readFile,
      )

      expect(errors).toEqual([
        expect.stringMatching(/OIDC_CLIENT_SECRET_FILE.*\/run\/secrets\/gone/),
      ])
    })

    it('reports an empty secret file', () => {
      const errors = errorsOf(
        { ...without('OIDC_CLIENT_SECRET'), OIDC_CLIENT_SECRET_FILE: '/run/secrets/empty' },
        readFile,
      )

      expect(errors).toEqual([expect.stringMatching(/OIDC_CLIENT_SECRET_FILE.*empty/)])
    })
  })

  describe('SMTP', () => {
    it('is optional: without it the instance is download-only', () => {
      const result = loadConfig(complete, noFiles)

      expect(result).toMatchObject({ ok: true, config: { smtp: undefined } })
    })

    it('reads host, From address and the defaults', () => {
      const result = loadConfig(
        { ...complete, SMTP_HOST: 'mail.example.test', SMTP_FROM: 'billing@example.test' },
        noFiles,
      )

      expect(result).toMatchObject({
        ok: true,
        config: {
          smtp: {
            host: 'mail.example.test',
            port: 587,
            user: undefined,
            password: undefined,
            from: 'billing@example.test',
          },
        },
      })
    })

    it.each([
      [{ SMTP_HOST: 'mail.example.test' }, 'SMTP_FROM'],
      [{ SMTP_FROM: 'billing@example.test' }, 'SMTP_HOST'],
      [{ SMTP_PORT: '25' }, 'SMTP_HOST'],
      [{ SMTP_USER: 'billing' }, 'SMTP_HOST'],
    ])('reports half-configured SMTP: %o lacks %s', (smtp, missing) => {
      expect(errorsOf({ ...complete, ...smtp })).toContainEqual(
        expect.stringContaining(`${missing} is missing`),
      )
    })

    it.each([
      ['SMTP_PORT', 'smtp'],
      ['SMTP_FROM', 'Billing Team'],
    ])('reports a malformed %s', (name, value) => {
      const errors = errorsOf({
        ...complete,
        SMTP_HOST: 'mail.example.test',
        SMTP_FROM: 'billing@example.test',
        [name]: value,
      })

      expect(errors).toEqual([expect.stringContaining(name)])
    })
  })
})
