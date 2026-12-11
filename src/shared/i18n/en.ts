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
  refusals: {
    ibanInvalid: 'The IBAN is not valid. Please check what you entered.',
    bicInvalid: 'The BIC is not valid. A BIC has 8 or 11 characters.',
    logoTooLarge: 'The file is too large. A logo may have 512 KB at most.',
    logoUnreadable: 'This file cannot be used as a logo. PNG and JPEG files are accepted.',
    numberCouldRepeat:
      'With this format and start value a number that was already assigned could come up again. Choose a higher start value or another prefix.',
    numberFormatOfOtherRange:
      'The other number range already has this format. Choose another prefix.',
  },
  settings: {
    operator: 'Company master data',
    intro:
      'These details are printed on every document and frozen at Issue: later changes affect future documents only. Company name, address and Steuernummer or USt-IdNr. are needed to issue an Invoice.',
    companyName: 'Company name',
    nameLine2: 'Second name line (optional)',
    nameLine2Hint: 'For example the owner of a sole proprietorship.',
    taxIdentifiers: { steuernummer: 'Steuernummer (tax number)', ustIdNr: 'USt-IdNr. (VAT ID)' },
    taxIdentifierHint: 'At least one of the two is needed.',
    email: 'Email (optional)',
    phone: 'Phone (optional)',
    website: 'Website (optional)',
    contactHint: 'Email, phone and website are printed in the sender block when filled in.',
    logo: 'Logo',
    logoIntro:
      'Optional. The logo is printed above the sender block. PNG and JPEG files of up to 512 KB are accepted.',
    logoAlt: 'Logo of the Operator',
    logoNone: 'No logo is stored.',
    logoFile: 'File for the logo',
    logoRemove: 'Remove logo',
    bank: 'Bank details',
    bankIntro:
      'Optional: an Invoice can be issued without bank details, for example when it is paid in cash. Bank details are printed on Invoices only.',
    accountHolder: 'Account holder',
    accountHolderHint: 'Leave empty if the company name is the account holder.',
    iban: 'IBAN',
    bic: 'BIC (optional)',
    bankName: 'Name of the bank (optional)',
    payment: 'Payment term',
    paymentTermDays: 'Payment term in days',
    paymentTermHint:
      'A whole number of days from the Invoice date, the same for every Customer. 0 means payable immediately. Without a payment term no Invoice can be issued.',
    footer: 'Footer text',
    footerIntro:
      'The footer text is printed on Invoices, Cancellation Invoices and Charging Receipts. This is where the legal details of a registered company go: legal form, seat, register court and number, managing directors. You are responsible for its content.',
    footerTexts: {
      de: 'Footer text for German documents',
      en: 'Footer text for English documents',
    },
    numberRanges: 'Number ranges',
    numberRangesIntro:
      'A number is made of prefix, year and counter, for example RE-2026-0001. The year comes from the document date; if the format contains the year, the counter restarts at 1 every year. A change applies to future numbers only. Numbers are assigned only at Issue.',
    ranges: {
      invoice: 'Invoices and Cancellation Invoices',
      chargingReceipt: 'Charging Receipts',
    },
    prefix: 'Prefix',
    withYear: 'Year in the number',
    counterDigits: 'Digits of the counter',
    nextCounter: 'Start value',
    nextCounterHint: 'The counter of the next number.',
    nextNumber: 'Next number: {{number}}',
    nextNumberAfterSave: 'Next number after saving: {{number}}',
  },
  invoices: {
    blockers: {
      customerName: 'The name of the Customer is missing.',
      paymentTerm: 'The payment term is missing.',
    },
  },
}
