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
    edit: 'Edit',
  },
  refusals: {
    priceVersionOnIssuedInvoice:
      'An Invoice has been issued with this price. It can no longer be changed or deleted.',
    tariffIsDefault:
      'This is the default Tariff. It can be neither archived nor deleted. Make another Tariff the default first.',
    tariffArchived:
      'This Tariff is archived. It cannot be named on an Assignment anew and cannot be the default Tariff.',
    tariffOnIssuedInvoice:
      'An Invoice has been issued with this Tariff. It can no longer be deleted, only archived.',
    tariffOnAssignment: 'An Assignment names this Tariff. Give it another Tariff first.',
  },
  transactions: {
    condition: 'Condition',
    notPriceable: 'Not priceable',
    notPriceableHint:
      'Not priceable: the Tariff of the Assignment has no price for the start day. Such Transactions reach no Draft until a price is added under “Tariffs”.',
  },
  assignments: {
    tariff: 'Tariff',
    tariffHint:
      'Without a choice the default Tariff applies. A change affects only Transactions that are on no issued Invoice.',
    defaultTariff: 'Default Tariff ({{name}})',
    archivedTariff: '{{name}} (archived)',
  },
  tariffs: {
    intro:
      'A Tariff is a price list. The default Tariff applies to every Assignment that names no other Tariff. All prices are gross prices: they include VAT.',
    name: 'Name',
    nameHint: 'The name is for your own overview only. It is printed nowhere.',
    currentPrice: 'Price per kWh today (gross)',
    currentFlatFee: 'Flat fee today (gross)',
    noPrice: 'no price',
    status: 'Status',
    default: 'Default Tariff',
    archived: 'Archived',
    new: 'New Tariff',
    create: 'Create Tariff',
    empty: 'No Tariffs yet.',
    rename: 'Rename',
    makeDefault: 'Make default Tariff',
    makeDefaultHint:
      'The default Tariff applies to every Assignment without a Tariff of its own. A change affects only Transactions that are on no issued Invoice.',
    isDefaultHint:
      'This is the default Tariff. It can be neither archived nor deleted while it is.',
    archive: 'Archive',
    archiveHint:
      'An archived Tariff is no longer offered for new Assignments. Assignments that name it keep it.',
    restore: 'Restore',
    delete: 'Delete Tariff',
    deleteHint: 'A Tariff can be deleted while no Invoice has been issued with it.',
    usedHint:
      'An Invoice has been issued with this Tariff. It can no longer be deleted, only archived.',
    manage: 'Default Tariff, archive and delete',
    priceVersions: 'Prices',
    validFrom: 'Valid from',
    energyPrice: 'Price per kWh (gross, in EUR)',
    energyPriceHint: 'Up to 4 decimals, for example 0.45 or 0.4567. 0 is allowed.',
    flatFee: 'Flat fee per Transaction (gross, in EUR)',
    flatFeeHint: 'Optional, in whole cents, for example 1.50. Empty means no flat fee.',
    noFlatFee: 'none',
    add: 'Add price',
    editPriceVersion: 'Change price',
    locked: 'locked',
    lockedHint:
      'Locked prices have priced a Transaction on an issued Invoice. They can no longer be changed or deleted. For a new price, add another one with a later start.',
    noPriceVersions:
      'No price yet. Without a price for their start day, Transactions are not priceable and reach no Draft.',
    priceHint:
      'A Transaction is priced as a whole with the price in force on its start day. It is never split across a price change.',
  },
  invoices: {
    flatFee: 'Flat fee (gross)',
  },
}
