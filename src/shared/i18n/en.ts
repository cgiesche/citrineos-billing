import type { Messages } from './de.ts'

type Partially<T> = { [K in keyof T]?: T[K] extends string ? string : Partially<T[K]> }

/**
 * The English message catalogue. It is behind the German one for now: what
 * the first runnable slice added exists in German only, and a missing English
 * text is shown in German until the English issue backfills it.
 */
export const en: Partially<Messages> = {
  app: {
    name: 'CitrineOS Billing',
    loading: 'Loading …',
    loadFailed: 'The application could not be loaded. Please reload the page.',
  },
  nav: {
    label: 'Main navigation',
    overview: 'Overview',
    customers: 'Customers',
    invoicingRun: 'Invoicing run',
    documents: 'Documents',
    transactions: 'Transactions',
    authorizations: 'Authorizations',
    stations: 'Stations',
    tariffs: 'Tariffs',
    settings: 'Settings',
    more: 'More',
  },
  language: {
    label: 'Language',
    de: 'Deutsch',
    en: 'English',
  },
  session: {
    logout: 'Log out',
  },
  refusals: {
    syncFailed: 'CitrineOS could not be read. Nothing was copied. Try again later.',
    syncRunning: 'A sync is already running. Wait until it has finished.',
    syncSchemaMismatch:
      'The sync is stopped: CitrineOS no longer provides everything that is read.',
  },
  sync: {
    run: 'Sync now',
    running: 'Syncing …',
    done_one:
      '{{count}} new Transaction copied ({{authorizations}} Authorizations, {{stations}} Stations read).',
    done_other:
      '{{count}} new Transactions copied ({{authorizations}} Authorizations, {{stations}} Stations read).',
    lastSuccess: 'Last sync',
    never: 'never',
    bySystem: 'System',
    stale: 'The last successful sync is older than 24 hours. Newer Transactions may be missing.',
    schemaMismatch:
      'The sync is stopped: CitrineOS no longer provides everything that is read. Missing: {{missing}}. The application keeps working with the data already copied.',
    failed:
      'The sync of {{time}} failed. Nothing was copied; it is retried automatically. Error: {{message}}',
  },
  placeholder: {
    body: 'This area is still empty. It arrives with a later version.',
  },
  notFound: {
    title: 'Page not found',
    body: 'There is nothing at this address.',
    action: 'Go to Overview',
  },
  noAccess: {
    title: 'No access',
    body: 'Your account has not been given access to this application. Ask the Operator of this installation, or log in with another account.',
    action: 'Log in with another account',
  },
  loginFailed: {
    title: 'Login failed',
    body: 'The login was not completed. Please try again.',
    action: 'Log in again',
  },
}
