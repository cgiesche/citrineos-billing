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
  common: {
    search: 'Search',
    optional: 'optional',
  },
  refusals: {
    assignmentOnIssuedInvoice:
      'Transactions of this Assignment are on an issued Invoice. It can no longer be deleted.',
    assignmentOnDraft: 'Transactions of this Assignment are on a Draft. Delete the Draft first.',
    assignmentLeavesIssuedTransaction:
      'Transactions of this Assignment are on an issued Invoice. The Assignment must keep covering them: it can end no earlier than the day of the last of them.',
    assignmentEndsBeforeItStarts: 'The Assignment ends before it starts.',
    transactionOnIssuedDocument:
      'This Transaction is on an issued Invoice. It cannot be dismissed.',
    transactionOnDraft: 'This Transaction is on a Draft. Delete the Draft first.',
    transactionAlreadyDismissed: 'This Transaction is already dismissed.',
    transactionNotDismissed: 'This Transaction is not dismissed.',
    periodEndsBeforeItStarts: 'The period ends before it starts.',
    periodOverlap: 'The period overlaps another Assignment or Exemption of this Authorization.',
  },
  transactions: {
    emptyFilter: 'No Transaction is in this condition.',
    customer: 'Customer',
    condition: 'Condition',
    allConditions: 'All conditions',
    conditions: {
      zeroQuantity: 'Zero quantity',
      dismissed: 'Dismissed',
      held: 'Held',
      unassigned: 'Unassigned',
      exempt: 'Exempt',
      notPriceable: 'Not priceable',
      uninvoiced: 'Uninvoiced',
      onDraft: 'On a Draft',
      onIssuedDocument: 'On an issued Invoice',
    },
    dismiss: 'Dismiss',
    dismissTitle: 'Dismiss Transaction',
    dismissIntro:
      'A Dismissed Transaction reaches no document until it is restored. The reason, the User and the time are recorded.',
    dismissReason: 'Reason',
    restore: 'Restore',
    dismissedBy: '{{reason}} ({{user}}, {{time}})',
  },
  unassigned: {
    title: 'Unassigned Transactions',
    intro:
      'Transactions whose Authorization was neither assigned to a Customer nor exempt on the day they started. They reach no document until the Authorization is assigned or exempt.',
    empty: 'Every Transaction is assigned or exempt.',
    count: 'Transactions',
    totalKwh: 'Total (kWh)',
    firstUse: 'First use',
    lastUse: 'Last use',
    assign: 'Assign',
    exempt: 'Exempt',
    assignTitle: 'Assign {{label}}',
    exemptTitle: 'Exempt {{label}}',
    noCustomers: 'There are no Customers yet. Create one under “Customers” first.',
  },
  customers: {
    companyName: 'Company name',
    contactPerson: 'Contact person (optional)',
    email: 'Email address (optional)',
    emailHint:
      'At most one address. With it you state that the Customer accepts documents by email.',
    defaultBillingMode: 'Billing Mode of new Assignments',
    vatId: 'VAT ID (optional)',
    search: 'Name or Customer Number',
    noMatch: 'No Customer matches this search.',
  },
  assignments: {
    billingMode: 'Billing Mode',
    billingModes: { invoiced: 'Invoiced', receiptOnly: 'Receipt-only (not available yet)' },
    billingModeHint: 'The Billing Mode cannot be changed afterwards.',
    tariff: 'Tariff',
    customer: 'Customer',
    chooseCustomer: 'Choose a Customer …',
    label: 'Label of the Authorization',
    change: 'Change period',
    edit: 'Change the period of the Assignment of {{label}}',
    editIntro:
      'A change affects only Transactions that are on no issued Invoice. To end an Assignment, set its “valid until”.',
    earliestEnd:
      'Transactions of this Assignment are on an issued Invoice. It can no longer be deleted and can end no earlier than {{day}}.',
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
