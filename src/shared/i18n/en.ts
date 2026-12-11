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
  common: {
    search: 'Search',
    optional: 'optional',
    edit: 'Edit',
  },
  refusals: {
    assignmentOnIssuedInvoice:
      'Transactions of this Assignment are on an issued Invoice. It can no longer be deleted.',
    assignmentLeavesIssuedTransaction:
      'Transactions of this Assignment are on an issued Invoice. The Assignment must keep covering them: it can end no earlier than the day of the last of them.',
    assignmentEndsBeforeItStarts: 'The Assignment ends before it starts.',
    transactionOnIssuedDocument:
      'This Transaction is on an issued Invoice. It cannot be dismissed.',
    transactionAlreadyDismissed: 'This Transaction is already dismissed.',
    transactionNotDismissed: 'This Transaction is not dismissed.',
    transactionNotHeld: 'This Transaction is not held.',
    transactionNotReleasable:
      'This Transaction cannot be released: a meter reading is missing, or the end reading is below the start reading. It can only be dismissed.',
    priceVersionOnIssuedInvoice:
      'An Invoice has been issued with this price. It can no longer be changed or deleted.',
    tariffIsDefault:
      'This is the default Tariff. It can be neither archived nor deleted. Make another Tariff the default first.',
    tariffArchived:
      'This Tariff is archived. It cannot be named on an Assignment anew and cannot be the default Tariff.',
    tariffOnIssuedInvoice:
      'An Invoice has been issued with this Tariff. It can no longer be deleted, only archived.',
    tariffOnAssignment: 'An Assignment names this Tariff. Give it another Tariff first.',
    syncFailed: 'CitrineOS could not be read. Nothing was copied. Try again later.',
    syncRunning: 'A sync is already running. Wait until it has finished.',
    syncSchemaMismatch:
      'The sync is stopped: CitrineOS no longer provides everything that is read.',
    receiptOnlyHasNoTariff:
      'A receipt-only Assignment has no Tariff. Its Transactions are valued by its Cost Basis.',
    assignmentNotReceiptOnly:
      'Only a receipt-only Assignment has a Cost Basis, a vehicle and an employer.',
    costBasisMissing: 'A receipt-only Assignment needs a Cost Basis.',
    costBasisMethodUnknown: 'This Cost Basis is not available here.',
    costBasisMethodStart:
      'A Cost Basis is valid from the start of the Assignment or from the first day of a later year.',
    periodEndsBeforeItStarts: 'The period ends before it starts.',
    periodOverlap: 'The period overlaps another Assignment or Exemption of this Authorization.',
    ibanInvalid: 'The IBAN is not valid. Please check what you entered.',
    bicInvalid: 'The BIC is not valid. A BIC has 8 or 11 characters.',
    logoTooLarge: 'The file is too large. A logo may have 512 KB at most.',
    logoUnreadable: 'This file cannot be used as a logo. PNG and JPEG files are accepted.',
    numberCouldRepeat:
      'With this format and start value a number that was already assigned could come up again. Choose a higher start value or another prefix.',
    numberFormatOfOtherRange:
      'The other number range already has this format. Choose another prefix.',
    numberFormatNotAllowed:
      'The law that governs this instance does not allow this format for this number range.',
    draftSpansTaxRegimes:
      'The Transactions of this period fall under two Tax Regimes, because the Tax Regime switches. An Invoice always lies within one Tax Regime. Choose a Billing Period that ends before the switch or starts with it.',
    overrideExists:
      'This Reference Value already has an Override from this day on. Remove it first.',
    overrideNotForAYear:
      'This Reference Value is dated by calendar year. An Override is for one whole year.',
    notAnIssuedInvoice: 'This Invoice has not been issued yet.',
    invoiceAlreadyCancelled: 'This Invoice has already been cancelled.',
    cancellationInvoiceCannotBeCancelled: 'A Cancellation Invoice cannot be cancelled.',
    noPaymentStatus: 'A cancelled Invoice and a Cancellation Invoice have no payment status.',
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
      unreceipted: 'Unreceipted',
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
    holdReasons: {
      readingMissing: 'A meter reading is missing.',
      readingsBackwards: 'The end reading is below the start reading.',
      totalContradicts:
        'The reading difference is more than 0.01 kWh away from the total CitrineOS reports.',
    },
    citrineosTotal: 'CitrineOS reports {{total}} kWh.',
    releasedBy: 'Released by {{user}}, {{time}}. Reason for the hold:',
    release: 'Release',
    releaseTitle: 'Release Transaction',
    releaseIntro:
      'The release accepts the reading difference as the quantity: {{quantity}} kWh. A quantity is never entered by hand. The User and the time are recorded; a release cannot be taken back, but the Transaction can still be dismissed.',
    releaseStale: 'If a later sync brings other readings, the release does not count for them.',
    heldHint:
      'Held: the quantity is in doubt, so the Transaction reaches no Draft. It leaves this condition by itself once a sync brings consistent data. With both readings, not running backwards, you can release it; otherwise only dismiss it.',
    notPriceableHint:
      "Not priceable: the Tariff of the Assignment has no price for the start day. Such Transactions reach no Draft until a price is added under “Tariffs”. For a receipt-only Assignment the Cost Basis lacks a value: the household's electricity price for the start day (on the Customer, under “Assignments”) or the statutory value for the year (under “Settings”).",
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
    withoutAuthorization: 'Without an Authorization',
    noRawToken: 'no token recorded',
    withoutAuthorizationHint:
      'Transactions without an Authorization were started with a token CitrineOS does not know. They can be neither assigned nor exempted, only dismissed. Create the Authorization in CitrineOS so that future Transactions of this token can be assigned.',
    dismissGroupTitle: 'Dismiss Transactions without an Authorization',
    dismissGroupIntro_one:
      'Dismisses the one Unassigned Transaction of this token ({{token}}). The reason, the User and the time are recorded.',
    dismissGroupIntro_other:
      'Dismisses the {{count}} Unassigned Transactions of this token ({{token}}). The reason, the User and the time are recorded.',
  },
  customers: {
    companyName: 'Company name',
    contactPerson: 'Contact person (optional)',
    email: 'Email address (optional)',
    emailHint:
      'At most one address. With it you state that the Customer accepts documents by email.',
    defaultBillingMode: 'Billing Mode of new Assignments',
    taxIdentifier: '{{label}} (optional)',
    search: 'Name or Customer Number',
    noMatch: 'No Customer matches this search.',
    customerReference: 'Customer Reference',
    customerReferenceHint:
      'Optional, for example a cost centre or an order number. Printed on Invoices as "Ihr Zeichen".',
  },
  assignments: {
    billingMode: 'Billing Mode',
    billingModes: { invoiced: 'Invoiced', receiptOnly: 'Receipt-only' },
    billingModeHint: 'The Billing Mode cannot be changed afterwards.',
    tariff: 'Tariff',
    tariffOrCostBasis: 'Tariff or Cost Basis',
    customer: 'Customer',
    chooseCustomer: 'Choose a Customer …',
    label: 'Label of the Authorization',
    change: 'Change period',
    edit: 'Change the period of the Assignment of {{label}}',
    editIntro:
      'A change affects only Transactions that are on no issued Invoice. To end an Assignment, set its “valid until”.',
    earliestEnd:
      'Transactions of this Assignment are on an issued Invoice. It can no longer be deleted and can end no earlier than {{day}}.',
    tariffHint:
      'Without a choice the default Tariff applies. A change affects only Transactions that are on no issued Invoice.',
    defaultTariff: 'Default Tariff ({{name}})',
    archivedTariff: '{{name}} (archived)',
  },
  costBasis: {
    title: 'Cost Basis',
    change: 'Change Cost Basis',
    dialogTitle: 'Cost Basis of the Assignment of {{label}}',
    receiptOnlyExplanation:
      'Receipt-only is meant for charging at home: the household pays for the electricity itself, and the Charging Receipt serves, for example, reimbursement by the employer. It is not an invoice and creates no receivable. A user who pays you for the electricity should be invoiced and hand the Invoice to the employer.',
    method: 'Cost Basis',
    methods: {
      householdSupplierPrice: "Household's electricity price",
      quantityOnly: 'Quantity only, no price',
    },
    chooseMethod: 'Choose a Cost Basis …',
    methodHint:
      'How the energy on the Charging Receipt is valued. No Tariff applies to this Assignment.',
    householdPrice: 'Electricity price per kWh',
    firstPriceHint:
      "From the household's electricity supply contract, valid from the start of the Assignment. Up to 4 decimals. It can be added and changed later.",
    householdPrices: "Household's electricity prices",
    householdPriceHint:
      "The price per kWh from the household's electricity supply contract, each from a day on. You work out any base-fee share or the average of a dynamic tariff yourself. Prices can be changed at any time.",
    noHouseholdPrice:
      'No price yet. Until then Transactions with this Cost Basis are not priceable.',
    setPrice: 'Save price',
    perKwh: '{{price}} per kWh',
    noValue: 'no value',
    vehicleReference: 'Vehicle',
    vehicleReferenceHint:
      'For example the licence plate. Without it no Charging Receipt can be issued.',
    employerName: 'Employer (optional)',
    employerAddress: 'Address of the employer (optional)',
    detailsTitle: 'Vehicle and employer',
    methodsTitle: 'Cost Basis by period',
    validFrom: 'Valid from',
    fromStart: '{{day}} (start of the Assignment)',
    methodStartHint: 'The start of the Assignment or the first day of a later year (1 January).',
    setMethod: 'Save Cost Basis',
    changeWithinYear:
      'You are changing the Cost Basis within a year that has begun. The Transactions of that year will be valued differently from before. A change usually takes effect on a 1 January.',
    close: 'Close',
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
  stations: {
    intro:
      'Every Station CitrineOS knows. Name, protocol and meter serial number come from CitrineOS and cannot be changed here. The Metering Statement is your own declaration of how the Station measures. The application does not check it, leaves out no Transaction because of it and changes no price. It decides how a document words where its energy quantities come from. An issued document keeps the Metering Statement that held when it was issued.',
    name: 'Name',
    protocol: 'Protocol',
    meterSerialNumber: 'Meter serial number',
    meteringStatement: 'Metering Statement',
    meteringStatementOf: 'Metering Statement of Station {{station}}',
    statements: {
      signedRecords: 'Signed records',
      conformityAssessedMeter: 'Conformity-assessed meter',
      notStated: 'Not stated',
    },
    notStatedMark: 'Metering Statement open',
    changed: 'changed by {{user}}, {{time}}',
    empty: 'No Stations yet. Run a sync under “Transactions” first.',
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
  settings: {
    operator: 'Company master data',
    intro:
      'These details are printed on every document and frozen at Issue: later changes affect future documents only. Company name, address and a tax identifier are needed to issue an Invoice.',
    companyName: 'Company name',
    nameLine2: 'Second name line (optional)',
    nameLine2Hint: 'For example the owner of a sole proprietorship.',
    taxRegime: {
      title: 'Tax Regime',
      intro:
        'The Tax Regime holds from a day on, until another one begins. The day a Transaction ended decides its Tax Regime and its VAT rate. Issued Invoices stay as they are.',
      current: 'In force today: {{name}}',
      initial: 'from the start',
      validFrom: 'Valid from',
      regime: 'Tax Regime',
      withoutVat: 'without VAT',
      add: 'Set Tax Regime',
      remove: 'Remove',
      priceWarning:
        'Entered prices stay unchanged: a change of the Tax Regime or of the VAT rate recalculates no price. Add a new price in the Tariffs from the day of the change if the price is to change.',
      tariffs: 'Go to Tariffs',
    },
    referenceValues: {
      title: 'Reference Values and Overrides',
      intro:
        'Reference Values are numbers the law or an authority publishes. They ship with every version of this application. With an Override you replace a Reference Value or fill in a missing one; it wins until you remove it, even when a later version ships a value for the same period. Only numbers can be overridden, never rules or legal texts.',
      source: 'Source: {{source}}',
      shipped: 'Shipped',
      shippedFrom: 'from {{day}}',
      shippedYear: '{{year}}',
      noneShipped: 'no value shipped',
      current: 'In force today',
      currentNone: 'no value',
      byOverride: 'Override',
      overrides: 'Overrides',
      noOverrides: 'No Overrides.',
      overrideFrom: 'from {{day}}',
      overrideYear: 'for {{year}}',
      reason: 'Reason',
      besideShipped: 'Shipped for this period:',
      differs: 'differs from the shipped value',
      sameAsShipped: 'equals the shipped value',
      createdBy: 'created by {{user}} on {{time}}',
      removedBy: 'removed by {{user}} on {{time}}',
      removed: 'removed',
      add: 'Create Override',
      validFrom: 'Valid from',
      year: 'Calendar year',
      value: { percent: 'Value in percent', pricePerKwh: 'Value per kWh', years: 'Value in years' },
      valueInvalid: 'Please enter a number.',
      remove: 'Remove',
      years_one: '{{count}} year',
      years_other: '{{count}} years',
    },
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
  run: {
    title: 'Create Drafts for a period',
    intro:
      'The Invoicing run first syncs with CitrineOS, shows what should be fixed beforehand, and then creates one Draft per Customer with the Uninvoiced Transactions of the period. None of it runs by itself: only you start it.',
    start: 'Start the Invoicing run',
    syncing: 'Syncing with CitrineOS …',
    syncNotDone:
      'The sync before the Invoicing run did not succeed: Transactions may be missing. You may continue anyway.',
    syncOutcomes: {
      running: 'Another sync was already running.',
      schemaMismatch: 'The sync is stopped: CitrineOS no longer provides everything that is read.',
      failed: 'CitrineOS could not be read.',
    },
    periodChosen: 'Period {{from}} – {{to}}',
    preCheckTitle: 'The following should be fixed before the Drafts are created:',
    preCheckProceed: 'You may create the Drafts anyway.',
    preCheckClean: 'Nothing needs fixing for this period.',
    items: {
      unassigned_one: '{{count}} Unassigned Transaction.',
      unassigned_other: '{{count}} Unassigned Transactions.',
      held_one: '{{count}} Held Transaction.',
      held_other: '{{count}} Held Transactions.',
      noPriceVersion_one: '{{count}} Transaction without a price for its start day.',
      noPriceVersion_other: '{{count}} Transactions without a price for their start day.',
      bareTokenLabel: 'Authorizations without a Label: the Invoice prints the bare token value.',
      noIban_one: '{{count}} Draft has a positive total, but no IBAN is stored.',
      noIban_other: '{{count}} Drafts have a positive total, but no IBAN is stored.',
      meteringStatement:
        'Stations with kWh lines whose Metering Statement is not "signed records":',
      taxRegimeSwitch:
        'The Tax Regime switches on {{days}}. These Customers therefore get two Drafts, one up to the day before and one from that day on:',
    },
    fix: {
      unassigned: 'Assign or exempt',
      held: 'Show Transactions',
      noPriceVersion: 'Show Tariffs',
      noIban: 'Enter bank details',
      meteringStatement: 'Set the Metering Statement',
    },
    draftsDue_one: '{{count}} Draft will be created.',
    draftsDue_other: '{{count}} Drafts will be created.',
    nothingDue: 'This period has no Uninvoiced Transactions that lack a Draft.',
    createDrafts: 'Create Drafts',
    createDraftsAnyway: 'Create Drafts anyway',
    created_one: '{{count}} Draft created.',
    created_other: '{{count}} Drafts created.',
    refused_one:
      '{{count}} Draft was not created: a Transaction started before the Tax Regime switch and ended after it.',
    refused_other:
      '{{count}} Drafts were not created: a Transaction started before the Tax Regime switch and ended after it.',
    singleTitle: 'One Customer with a free Billing Period',
    reviewTitle: 'Review and issue Drafts',
    selectDraft: 'Choose a Draft to review it with its preview.',
    missingData: 'data missing',
    issueAll: 'Issue all',
    issueAllConfirm_one:
      '{{count}} Draft without missing data will be issued. This cannot be undone: each Invoice gets its number and today’s date, and the PDF is stored unchangeably.',
    issueAllConfirm_other:
      '{{count}} Drafts without missing data will be issued. This cannot be undone: each Invoice gets its number and today’s date, and the PDF is stored unchangeably.',
    issueAllSkips_one: '{{count}} Draft with missing data is skipped.',
    issueAllSkips_other: '{{count}} Drafts with missing data are skipped.',
    issueAllNow: 'Issue all for good',
    issuedAll: 'Issued: {{issued}}. Skipped: {{skipped}}.',
    backToList: 'Back to the list',
    previewOf: 'Preview of the Draft for {{name}}',
  },
  invoices: {
    blockers: {
      customerName: 'The name of the Customer is missing.',
      paymentTerm: 'The payment term is missing.',
      operatorTaxIdentifier: 'A tax identifier of the Operator is missing ({{identifiers}}).',
      referenceValueMissing:
        'A Reference Value this Draft needs has neither a shipped value nor an Override for the period. Create an Override:',
      twoTaxRegimes:
        'The Transactions fall under two Tax Regimes. Delete the Draft and create it again for a period within one Tax Regime.',
      lineWithoutAmount:
        'The Draft has a blocked line. Fix the cause or remove the line from the Draft.',
    },
    missingReferenceValue: '{{name}} on {{day}}: there is no value.',
    blockedLine: 'blocked line',
    blockedHeld: 'Blocked: the Transaction is held. {{reason}}',
    blockedNoPrice: 'Blocked: the Transaction has no price for its start day.',
    removeLine: 'Remove',
    refreshHint:
      'The Billing Period has Uninvoiced Transactions of this Customer that are not on the Draft (count: {{count}}).',
    refresh: 'Refresh Draft',
    flatFee: 'Flat fee (gross)',
    totalWithoutVat: 'Total',
    grossAtRate: 'of which at {{rate}} (gross)',
    netAtRate: 'Net amount at {{rate}}',
    taxRegime: 'Tax Regime',
    unitPriceWithoutVat: 'Price per kWh',
    flatFeeWithoutVat: 'Flat fee',
    amountWithoutVat: 'Amount',
    invoice: 'Invoice',
    cancellationInvoice: 'Cancellation Invoice',
    issuedByUser: 'Issued by',
    cancelledByUser: 'Cancelled by',
    dueOn: 'Due on',
    cancels: 'Cancels Invoice',
    cancelledBy: 'This Invoice was cancelled by Cancellation Invoice {{number}} of {{date}}.',
    showCancellationInvoice: 'Show the Cancellation Invoice',
    cancellationReason: 'Reason for the cancellation',
    status: {
      label: 'Status',
      open: 'open',
      overdue: 'open, overdue',
      paid: 'paid',
      cancelled: 'cancelled',
    },
    payment: {
      title: 'Payment status',
      intro:
        'The payment status is set by hand and can be taken back at any time. There are no partial payments and no amounts.',
      paidDate: 'Paid on',
      note: 'Note',
      noteOptional: 'Note (optional)',
      markPaid: 'Mark as paid',
      markOpen: 'Mark as open again',
      paidOn: 'Paid on {{date}}.',
      overdueHint: 'The due date has passed.',
    },
    cancel: {
      title: 'Cancel',
      intro:
        'An issued Invoice is never changed. To correct it, it is cancelled in full; its Transactions can then be invoiced anew.',
      action: 'Cancel this Invoice …',
      confirm:
        'A cancellation cannot be undone: the Cancellation Invoice is issued at once with the next Invoice number and today’s date, and the Transactions of this Invoice are uninvoiced again.',
      paidWarning:
        'This Invoice is marked as paid. A refund has to be made outside this application.',
      reasonHint: 'The reason is stored and is not printed on the Cancellation Invoice.',
      now: 'Cancel for good',
    },
  },
}
