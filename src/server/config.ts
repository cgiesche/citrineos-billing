import { readFileSync } from 'node:fs'
import { type JurisdictionCode, jurisdictionCodes } from './jurisdiction/index.ts'

/**
 * Instance configuration (spec section 15.4), read from environment variables.
 * The names are fixed here; `.env.example` documents them.
 */
export type Config = {
  port: number
  logLevel: LogLevel
  databaseUrl: string
  /** Origin the browser uses, without a trailing slash. */
  publicUrl: string
  oidc: { issuerUrl: string; clientId: string; clientSecret: string }
  accessClaim: AccessClaim
  citrineos: { hasuraUrl: string; clientId: string; clientSecret: string }
  pollIntervalMinutes: number
  timeZone: string
  jurisdiction: JurisdictionCode
  /** Absent: the instance is download-only. */
  smtp: SmtpConfig | undefined
}

/** Only an account whose ID token carries this value in this claim may log in. */
export type AccessClaim = { name: string; value: string }

export type SmtpConfig = {
  host: string
  port: number
  user: string | undefined
  password: string | undefined
  from: string
}

const logLevels = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const
export type LogLevel = (typeof logLevels)[number]

export type ConfigResult = { ok: true; config: Config } | { ok: false; errors: string[] }

type Env = Record<string, string | undefined>
type ReadFile = (path: string) => string

/** A check returns the reason a value is malformed, or nothing when it is fine. */
type Check = (value: string) => string | undefined

export function loadConfig(
  env: Env,
  readFile: ReadFile = (path) => readFileSync(path, 'utf8'),
): ConfigResult {
  const errors: string[] = []

  const plain = (name: string) => env[name]?.trim() || undefined

  /** A secret comes from `NAME` or from the file `NAME_FILE` points to. */
  const secretValue = (name: string): { value: string | undefined; failed: boolean } => {
    const fileName = `${name}_FILE`
    const direct = plain(name)
    const path = plain(fileName)
    if (direct !== undefined && path !== undefined) {
      errors.push(`${name} and ${fileName} are both set. Set only one of them.`)
      return { value: undefined, failed: true }
    }
    if (path === undefined) return { value: direct, failed: false }
    let content: string
    try {
      content = readFile(path).trim()
    } catch {
      errors.push(`${fileName} points to ${path}, which cannot be read.`)
      return { value: undefined, failed: true }
    }
    if (content === '') {
      errors.push(`${fileName} points to ${path}, which is empty.`)
      return { value: undefined, failed: true }
    }
    return { value: content, failed: false }
  }

  const checked = (name: string, value: string | undefined, check?: Check) => {
    if (value === undefined) return undefined
    const problem = check?.(value)
    if (problem === undefined) return value
    errors.push(`${name} is malformed: ${problem}.`)
    return undefined
  }

  const optional = (name: string, check?: Check) => checked(name, plain(name), check)

  const required = (name: string, check?: Check) => {
    const value = plain(name)
    if (value === undefined) errors.push(`${name} is missing.`)
    return checked(name, value, check)
  }

  const optionalSecret = (name: string, check?: Check) =>
    checked(name, secretValue(name).value, check)

  const requiredSecret = (name: string, check?: Check) => {
    const { value, failed } = secretValue(name)
    if (value === undefined && !failed) errors.push(`${name} is missing. Set it or ${name}_FILE.`)
    return checked(name, value, check)
  }

  const config = {
    port: Number(optional('PORT', integerBetween(1, 65535)) ?? 3000),
    logLevel: (optional('LOG_LEVEL', oneOf(logLevels)) ?? 'info') as LogLevel,
    databaseUrl: requiredSecret('DATABASE_URL', url(['postgres:', 'postgresql:'])),
    publicUrl: originOf(required('PUBLIC_URL', origin)),
    oidc: {
      issuerUrl: required('OIDC_ISSUER_URL', url(web)),
      clientId: required('OIDC_CLIENT_ID'),
      clientSecret: requiredSecret('OIDC_CLIENT_SECRET'),
    },
    accessClaim: {
      name: required('ACCESS_CLAIM_NAME'),
      value: required('ACCESS_CLAIM_VALUE'),
    },
    citrineos: {
      hasuraUrl: required('CITRINEOS_HASURA_URL', url(web)),
      clientId: required('CITRINEOS_CLIENT_ID'),
      clientSecret: requiredSecret('CITRINEOS_CLIENT_SECRET'),
    },
    pollIntervalMinutes: Number(
      optional('POLL_INTERVAL_MINUTES', integerBetween(1, 24 * 60)) ?? 60,
    ),
    timeZone: required('TIME_ZONE', timeZone),
    jurisdiction: required('JURISDICTION', oneOf(jurisdictionCodes)) as
      | JurisdictionCode
      | undefined,
    smtp: undefined as SmtpConfig | undefined,
  }

  const smtpNames = ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM']
  const wantsSmtp = smtpNames.some(
    (name) => plain(name) !== undefined || plain(`${name}_FILE`) !== undefined,
  )
  if (wantsSmtp) {
    const smtp = {
      host: required('SMTP_HOST'),
      port: Number(optional('SMTP_PORT', integerBetween(1, 65535)) ?? 587),
      user: optional('SMTP_USER'),
      password: optionalSecret('SMTP_PASSWORD'),
      from: required('SMTP_FROM', emailAddress),
    }
    config.smtp = smtp as SmtpConfig
  }

  // Every undefined required value has pushed an error, so without errors the
  // object is complete.
  return errors.length > 0 ? { ok: false, errors } : { ok: true, config: config as Config }
}

const web = ['http:', 'https:']

// Reasons never repeat the value: it may hold a password.
function url(protocols: string[]): Check {
  const expected = protocols.map((p) => `${p}//`).join(' or ')
  return (value) => {
    const parsed = URL.parse(value)
    if (parsed === null || !protocols.includes(parsed.protocol) || parsed.hostname === '') {
      return `expected a URL starting with ${expected}`
    }
  }
}

const origin: Check = (value) => {
  const problem = url(web)(value)
  if (problem !== undefined) return problem
  const parsed = new URL(value)
  if (value !== parsed.origin && value !== `${parsed.origin}/`) {
    return 'expected scheme, host and optional port only, without a path'
  }
  // The session cookie is secure: a browser keeps it over plain HTTP on its own machine only.
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname)
  if (parsed.protocol === 'http:' && !local && !parsed.hostname.endsWith('.localhost')) {
    return 'expected https:// (http:// works for localhost only, because the session cookie is secure)'
  }
}

const originOf = (value: string | undefined) =>
  value === undefined ? undefined : new URL(value).origin

function integerBetween(min: number, max: number): Check {
  return (value) => {
    const number = Number(value)
    if (!/^\d+$/.test(value) || number < min || number > max) {
      return `expected a whole number from ${min} to ${max}`
    }
  }
}

function oneOf(allowed: readonly string[]): Check {
  return (value) => {
    if (!allowed.includes(value)) return `expected ${allowed.join(', ')}`
  }
}

const timeZone: Check = (value) => {
  const expected = 'expected an IANA time zone such as Europe/Berlin'
  // An offset such as +01:00 is a valid time zone for Intl, but has no daylight saving rules.
  if (!/^[A-Za-z]/.test(value)) return expected
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
  } catch {
    return expected
  }
}

const emailAddress: Check = (value) => {
  if (!/^[^\s@<>]+@[^\s@<>]+$/.test(value)) {
    return 'expected a bare email address such as billing@example.org'
  }
}
