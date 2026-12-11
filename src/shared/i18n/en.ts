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
  refusals: {
    syncFailed: 'CitrineOS could not be read. Nothing was copied. Try again later.',
    syncRunning: 'A sync is already running. Wait until it has finished.',
    syncSchemaMismatch:
      'The sync is stopped: CitrineOS no longer provides everything that is read.',
    periodEndsBeforeItStarts: 'The period ends before it starts.',
    periodOverlap: 'The period overlaps another Assignment or Exemption of this Authorization.',
  },
  periodConflict: {
    assignment:
      'The period overlaps the Assignment of this Authorization to {{customer}} ({{period}}).',
    exemption: 'The period overlaps an Exemption of this Authorization ({{period}}).',
  },
  authorizations: {
    intro:
      'Every Authorization a sync has seen in CitrineOS. It stays here even when it is changed or deleted in CitrineOS.',
    label: 'Label',
    token: 'Token',
    status: 'Status in CitrineOS',
    current: 'Today',
    assignedTo: 'assigned: {{customer}}',
    exempt: 'exempt',
    neither: 'neither assigned nor exempt',
    empty: 'No Authorizations yet. Run a sync under “Transactions” first.',
    labelIntro:
      'The Label is shown in lists and printed on documents. Without a text of your own it is the name from CitrineOS, otherwise the token value. An issued document keeps the Label it had at Issue.',
    ownLabel: 'Own text (optional)',
    citrineosNameHint: 'Name in CitrineOS: {{name}}',
    resetToCitrineosName: 'Reset to CitrineOS name',
    entries: 'Assignments and Exemptions',
    entriesIntro:
      'On any day an Authorization is assigned to a Customer, exempt, or neither. The periods never overlap. Assignments are managed on the Customer.',
    kind: 'Kind',
    kinds: { assignment: 'Assignment', exemption: 'Exemption' },
    customer: 'Customer',
    period: 'Period',
    noEntries: 'This Authorization is neither assigned nor exempt.',
  },
  exemptions: {
    add: 'Add Exemption',
    edit: 'Change Exemption',
    change: 'Change',
    intro:
      'Transactions that start within an Exemption are not billed, for example those of the Operator’s own card.',
    validFrom: 'Exempt from',
    validTo: 'Exempt until (optional)',
  },
}
