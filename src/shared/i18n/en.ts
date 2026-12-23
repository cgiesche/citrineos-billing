import type { Messages } from './de.ts'

/**
 * The English message catalogue. It holds every text the German one holds: a
 * missing or a surplus key fails the type check.
 */
export const en: Messages = {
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
    save: 'Save',
    saved: 'Saved.',
    cancel: 'Cancel',
    delete: 'Delete',
    edit: 'Edit',
    back: 'Back',
    search: 'Search',
    none: 'No entries.',
    failed: 'That did not work. Please try again.',
    invalidInput: 'Please check what you entered.',
    openEnded: 'open-ended',
    periodFrom: 'From',
    periodTo: 'To',
    yes: 'yes',
    no: 'no',
    optional: 'optional',
    close: 'Close',
    states: { label: 'State', current: 'in force today', future: 'future', past: 'past' },
    leave: {
      title: 'Discard changes?',
      text: 'Your changes are not saved yet. If you leave the page, they are lost.',
      discard: 'Discard changes',
      stay: 'Continue editing',
    },
  },
  table: {
    failed: 'The data could not be loaded.',
    retry: 'Try again',
    reset: 'Reset search and filters',
    actions: 'Actions',
  },
  address: {
    street: 'Street and house number',
    postalCode: 'Postal code',
    city: 'City',
    country: 'Country (code, e.g. DE)',
  },
  refusals: {
    notPurgeable:
      'Something you selected can no longer be purged. The Purge list was reloaded; please select again.',
    purgeLeavesDocumentBehind:
      'A selected document can only be purged together with the documents named beside it. Select them too.',
    horizonBeyondRetentionPeriod:
      'The retention horizon cannot be longer than the shortest Retention Period: the sync would copy the Transactions of purged documents back.',
    retentionPeriodBelowHorizon:
      'This would leave a Retention Period shorter than the retention horizon: the sync would copy the Transactions of purged documents back. Shorten the retention horizon first.',
    userHasActs: 'A recorded act names this User. The record cannot be deleted.',
    customerArchived:
      'This Customer is archived. It gets no Assignments and no Drafts. Restore it first.',
    customerNotArchived: 'This Customer is not archived.',
    customerHasIssuedDocuments:
      'Documents were issued to this Customer. It cannot be deleted, only archived.',
    customerWithoutIssuedDocuments:
      'This Customer never received a document. It is deleted, not archived.',
    customerArchiveBlocked:
      'The Customer still has Drafts, or Uninvoiced or Unreceipted Transactions. Put them on an issued document or dismiss them first.',
    notFound: 'This entry no longer exists.',
    noTransactionsForDraft: 'The period has no Transactions that can go onto a Draft.',
    issueBlocked: 'The Draft cannot be issued yet. Details are missing.',
    notADraft: 'This document is no longer a Draft.',
    priceVersionExists: 'There is already a price for this day.',
    assignmentOnIssuedInvoice:
      'Transactions of this Assignment are on an issued document. It can no longer be deleted.',
    discrepancyNotOpen:
      'This Discrepancy has ended already: it was acknowledged, or it ended by itself.',
    assignmentLeavesIssuedTransaction:
      'Transactions of this Assignment are on an issued document. The Assignment must keep covering them: it can end no earlier than the day of the last of them.',
    assignmentEndsBeforeItStarts: 'The Assignment ends before it starts.',
    transactionOnIssuedDocument:
      'This Transaction is on an issued document. It cannot be dismissed.',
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
    employerNameMissing: 'The address of the employer needs a name. Enter the employer.',
    costBasisMissing: 'A receipt-only Assignment needs a Cost Basis.',
    costBasisMethodUnknown: 'This Cost Basis is not available here.',
    costBasisMethodStart:
      'A Cost Basis is valid from the start of the Assignment, or from a later day on which a new Receipt Period has to begin.',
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
    overrideExists:
      'This Reference Value already has an Override from this day on. Remove it first.',
    overrideNotForAYear:
      'This Reference Value is dated by calendar year. An Override is for one whole year.',
    notAnIssuedInvoice: 'This Invoice has not been issued yet.',
    notAnIssuedChargingReceipt: 'This Charging Receipt has not been issued yet.',
    chargingReceiptAlreadyWithdrawn: 'This Charging Receipt has already been withdrawn.',
    costBasisMethodBlocked:
      'A Charging Receipt is issued that was valued by the Cost Basis you are changing. It can only change once every such Charging Receipt is withdrawn.',
    invoiceAlreadyCancelled: 'This Invoice has already been cancelled.',
    cancellationInvoiceCannotBeCancelled:
      'This document itself cancels an Invoice ({{cancellationInvoice}}). It cannot be cancelled.',
    noPaymentStatus:
      'A cancelled Invoice and the document that cancels it ({{cancellationInvoice}}) have no payment status.',
    emailNotConfigured: 'This instance sends no email: no SMTP settings are configured.',
    cancelledInvoiceNotEmailed:
      'A cancelled Invoice can no longer be emailed. It stays downloadable.',
    withdrawnChargingReceiptNotEmailed:
      'A withdrawn Charging Receipt can no longer be emailed. It stays downloadable.',
    archivedCustomerNotEmailed:
      'The documents of an Archived Customer cannot be emailed. They stay downloadable.',
    userWithoutEmail: 'No email address is known for your User.',
  },
  transactions: {
    intro:
      'Finished Transactions as they were copied from CitrineOS. A running Transaction appears only once it has ended.',
    position: 'No.',
    evse: 'Charge point {{number}}',
    start: 'Start',
    end: 'End',
    station: 'Station',
    authorization: 'Authorization',
    meterStart: 'Start reading (kWh)',
    meterStop: 'End reading (kWh)',
    quantity: 'Quantity (kWh)',
    noAuthorization: 'without an Authorization',
    empty: 'No Transactions yet. Run a sync.',
    restoreCustomer: 'Restore Customer',
    ofArchivedCustomerHint:
      'Nothing is created for an Archived Customer. Restore the Customer or dismiss the Transaction.',
    emptyFilter: 'No Transaction is in this condition.',
    customer: 'Customer',
    condition: 'Condition',
    allConditions: 'All conditions',
    conditions: {
      ofArchivedCustomer: 'Transaction of an Archived Customer',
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
    new: 'New Customer',
    create: 'Create Customer',
    customerNumber: 'Customer Number',
    name: 'Name',
    kind: 'Kind',
    kinds: { private: 'Private person', business: 'Business' },
    city: 'City',
    masterData: 'Master data',
    save: 'Save master data',
    noEmail: 'none: documents only for download',
    tabs: {
      label: 'Parts of the Customer',
      assignments: 'Assignments',
      documents: 'Documents',
      masterData: 'Master data',
    },
    figures: {
      currentAssignments: 'Current Assignments',
      openInvoices: 'Open Invoices',
      overdue: 'overdue: {{count}}',
      openAmount: 'Open amount',
      lastDocument: 'Last document',
    },
    addressHint: 'The address is needed to issue an Invoice.',
    empty: 'No Customers yet.',
    companyName: 'Company name',
    contactPerson: 'Contact person',
    email: 'Email address',
    emailHint:
      'At most one address. With it you state that the Customer accepts documents by email.',
    defaultBillingMode: 'Billing Mode of new Assignments',
    taxIdentifier: '{{label}} (optional)',
    search: 'Name or Customer Number',
    showArchived: 'Show Archived Customers',
    emptyArchived: 'There are no Archived Customers.',
    noMatch: 'No Customer matches this search.',
    customerReference: 'Customer Reference',
    customerReferenceHint:
      'Optional, for example a cost centre or an order number. Printed on Invoices as “Your reference” or “Ihr Zeichen”.',
    documentLanguage: 'Document language',
    documentLanguageHint:
      'The language of this Customer’s documents. A document has exactly one language; it is frozen at Issue. A change affects future documents only.',
  },
  removal: {
    deleteIntro:
      'This Customer never received a document. Its Assignments and Drafts are deleted with it; its Transactions are Unassigned Transactions again afterwards. Its Customer Number is not handed out again.',
    delete: 'Delete Customer',
    deleteConfirm: 'Delete the Customer "{{name}}" for good?',
    archiveIntro:
      'Documents were issued to this Customer. It therefore cannot be deleted, only archived: it disappears from lists and pickers, all its Assignments end today, and it gets no new Drafts and no emails. Its issued documents stay readable and downloadable, its master data unchanged.',
    archive: 'Archive Customer',
    archiveConfirm: 'Archive the Customer "{{name}}"? All its Assignments end today.',
    blocked: 'The Customer cannot be archived yet. Bill or dismiss the following first:',
    drafts: {
      invoice: 'Invoice Draft for {{period}}',
      chargingReceipt: 'Charging Receipt Draft for {{period}}',
    },
    transaction: 'Transaction of {{time}} ({{condition}})',
    archived:
      'This Customer has been archived since {{time}}. It gets no Assignments, no Drafts and no emails; its issued documents are kept.',
    restore: 'Restore Customer',
    restoreConfirm: 'Restore the Customer "{{name}}"?',
    restoreHint: 'Ended Assignments stay ended.',
  },
  assignments: {
    title: 'Assignments',
    intro:
      'An Assignment says that an Authorization belongs to this Customer for a period. Its Transactions are invoiced to this Customer.',
    authorization: 'Authorization',
    token: 'Token value',
    validFrom: 'Valid from',
    validTo: 'Valid until (optional)',
    period: 'Period',
    add: 'Assign Authorization',
    assignment: 'Assignment',
    periodAndMode: 'Period and billing',
    savePeriod: 'Save period',
    lastDay: 'Last day',
    end: 'End Assignment',
    endTitle: 'End the Assignment of {{label}}',
    endIntro:
      'Transactions after the last day no longer belong to this Customer; the Authorization is free again afterwards. Transactions until then still go on documents of this Customer.',
    hasEnded: 'It ended on {{day}}.',
    tariffOfAssignment: 'Applies to this Assignment',
    noFreeAuthorization: 'No free Authorization found.',
    alsoTaken: 'Also show those assigned or exempt today',
    firstTransactionHint: 'Prefilled with the day of the first Transaction of this Authorization.',
    empty: 'No Authorization is assigned to this Customer yet.',
    noAuthorizations: 'No Authorizations are known yet. Run a sync under “Transactions” first.',
    billingMode: 'Billing Mode',
    billingModes: { invoiced: 'Invoiced', receiptOnly: 'Receipt-only' },
    billingModeHint: 'The Billing Mode cannot be changed afterwards.',
    tariff: 'Tariff',
    tariffOrCostBasis: 'Tariff or Cost Basis',
    customer: 'Customer',
    chooseCustomer: 'Choose a Customer …',
    label: 'Label of the Authorization',
    edit: 'Change the period of the Assignment of {{label}}',
    editIntro:
      'A change affects only Transactions that are on no issued Invoice. Without a “valid until” the Assignment goes on.',
    earliestEnd:
      'Transactions of this Assignment are on an issued Invoice. It can no longer be deleted and can end no earlier than {{day}}.',
    tariffHint:
      'Without a choice the default Tariff applies. A change affects only Transactions that are on no issued document.',
    defaultTariff: 'Default Tariff ({{name}})',
    archivedTariff: '{{name}} (archived)',
    netTariffForPrivateCustomer:
      'This Customer is a private person, but a Tariff with net prices applies to the Assignment of {{labels}}. That is allowed; the Invoice then shows net prices and adds VAT.',
    bothPriceKinds:
      'The current Assignments of this Customer resolve to Tariffs with gross and with net prices. The Customer gets two Invoices per Billing Period: one with gross prices and one with net prices.',
    saveTariff: 'Save Tariff',
    tariffTitle: 'Tariff of the Assignment of {{label}}',
    delete: 'Delete Assignment',
    deleteConfirm:
      'Delete the Assignment of {{label}} ({{period}})? Its Transactions are then unassigned again and leave every Invoice Draft. The Charging Receipt Drafts, the Cost Basis and the electricity prices of the Assignment are deleted with it.',
  },
  costBasis: {
    title: 'Cost Basis',
    change: 'Change Cost Basis',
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
    employer: 'Employer',
    employerAddressOf: 'Address of the employer',
    vehicleReferenceMissing: 'Without a vehicle no Charging Receipt can be issued.',
    saveDetails: 'Save vehicle and employer',
    addMethod: 'Set a Cost Basis from a day on',
    firstMethodStays: 'The Assignment starts with it. It can only be changed.',
    addPrice: 'Add electricity price',
    changePrice: 'Change electricity price',
    replacesEntry: 'There is an entry from that day already. It is replaced.',
    valueMissing:
      'The Cost Basis has no value. Transactions without a value are not priceable and reach no Charging Receipt.',
    employerNameHint:
      'With an employer the Charging Receipt is addressed from the Customer to the employer. Without one it is addressed from you to the Customer.',
    employerAddress: 'Address of the employer (optional)',
    detailsTitle: 'Vehicle and employer',
    methodsTitle: 'Cost Basis by period',
    validFrom: 'Valid from',
    fromStart: '{{day}} (start of the Assignment)',
    methodStartHint:
      'The start of the Assignment, or a later day on which a new Receipt Period has to begin.',
    setMethod: 'Save Cost Basis',
    changeWithinYear:
      'This change takes effect on a day that has begun already. The Transactions from that day on will be valued differently from before. Once a Charging Receipt is issued for them, the change is blocked.',
    deleteMethod: 'Delete Cost Basis',
    deleteMethodConfirm:
      'Delete the Cost Basis “{{name}}” from {{day}}? From that day the Cost Basis before it applies again.',
    deletePrice: 'Delete electricity price',
    deletePriceConfirm:
      'Delete the electricity price {{price}} from {{day}}? Where the household price is the Cost Basis, the price before it applies again from that day. Without one, these Transactions cannot be priced.',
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
    token: 'Token value',
    status: 'Status in CitrineOS',
    current: 'Today',
    assignedTo: 'assigned: {{customer}}',
    exempt: 'exempt',
    neither: 'neither assigned nor exempt',
    empty: 'No Authorizations yet. Run a sync under “Transactions” first.',
    search: 'Search by Label or token value',
    noMatch: 'No Authorization matches this search.',
    moreFound: '{{count}} more. Search to narrow them down.',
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
      'Every Station CitrineOS knows. Name and protocol come from CitrineOS and cannot be changed here. The Metering Statement is your own declaration of how the Station measures. The application does not check it, leaves out no Transaction because of it and changes no price. It decides how a document words where its energy quantities come from. An issued document keeps the Metering Statement that held when it was issued.',
    name: 'Name',
    protocol: 'Protocol',
    meteringStatement: 'Metering Statement',
    meteringStatementOf: 'Metering Statement of Station {{station}}',
    statements: {
      signedRecords: 'Signed records',
      conformityAssessedMeter: 'Conformity-assessed meter',
      notStated: 'Not stated',
    },
    notStatedMark: 'Metering Statement not stated',
    changed: 'changed by {{user}}, {{time}}',
    empty: 'No Stations yet. Run a sync under “Transactions” first.',
    change: 'Change Metering Statement',
    save: 'Save Metering Statement',
    changeHint:
      'The Metering Statement is your own declaration. Issued documents keep the Metering Statement in force when they were issued.',
  },
  bookkeepingExport: {
    title: 'Bookkeeping Export',
    intro:
      'One ZIP for the tax advisor or a tax audit: tables (CSV) of every document issued in the span, with the original PDFs and a description. The export is not stored and recorded nowhere.',
    from: 'Issued from',
    to: 'Issued to',
    presets: {
      previousMonth: 'Previous month',
      previousQuarter: 'Previous quarter',
      previousYear: 'Previous year',
    },
    download: 'Download export',
    invalidSpan: 'The span ends before it starts.',
  },
  customerDataExport: {
    download: 'Export Customer data',
    note: 'ZIP with master data, Assignments, Transactions, Deliveries and all PDFs, to answer the Customer’s request for their data. The export is not stored.',
  },
  exemptions: {
    add: 'Add Exemption',
    edit: 'Change Exemption',
    change: 'Change',
    intro:
      'Transactions that start within an Exemption are not billed, for example those of the Operator’s own card.',
    validFrom: 'Exempt from',
    validTo: 'Exempt until (optional)',
    delete: 'Delete Exemption',
    deleteConfirm:
      'Delete the Exemption ({{period}})? Transactions of this period are then no longer exempt.',
  },
  settings: {
    pages: {
      label: 'Settings topics',
      company: 'Company',
      tax: 'Tax and values',
      numberRanges: 'Number ranges',
      email: 'Email',
      retention: 'Retention',
      users: 'Users',
    },
    operator: 'Company master data',
    saveOperator: 'Save company master data',
    intro:
      'These details are frozen when a document is issued: later changes affect future documents only. Company name, address and a tax identifier are needed to issue an Invoice.',
    companyName: 'Company name',
    nameLine2: 'Second name line',
    nameLine2Hint: 'For example the owner of a sole proprietorship.',
    taxRegime: {
      title: 'Tax Regime',
      intro:
        'The Tax Regime holds from a day on, until another one begins. The day a Transaction ended decides its Tax Regime and its VAT rate. Issued Invoices stay as they are.',
      initial: 'from the start',
      validFrom: 'Valid from',
      regime: 'Tax Regime',
      withoutVat: 'without VAT',
      add: 'Set Tax Regime',
      save: 'Save Tax Regime',
      saveIntro:
        'A Tax Regime already set for the same day is replaced. Invoice Drafts are adjusted.',
      remove: 'Remove',
      removeTitle: 'Remove change of Tax Regime',
      removeConfirm:
        'Remove “{{name}}” from {{day}}? From that day the Tax Regime before it applies again. Invoice Drafts are adjusted.',
      priceWarning:
        'Entered prices stay unchanged: a change of the Tax Regime or of the VAT rate recalculates no price. Add a new price in the Tariffs from the day of the change if the price is to change.',
      tariffs: 'Go to Tariffs',
    },
    referenceValues: {
      title: 'Reference Values',
      name: 'Reference Value',
      intro:
        'Reference Values are numbers the law or an authority publishes. They ship with every version of this application.',
      overridesIntro:
        'With an Override you replace a Reference Value or fill in a missing one; it wins until you remove it, even when a later version ships a value for the same period. Only numbers can be overridden, never rules or legal texts.',
      source: 'Source: {{source}}',
      shipped: 'Shipped',
      fromDay: 'from {{day}}',
      forYear: 'for {{year}}',
      noneShipped: 'no value shipped',
      current: 'In force today',
      currentNone: 'no value',
      byOverride: 'Override',
      overrides: 'Overrides',
      noOverrides: 'No Overrides.',
      override: 'Your value',
      reason: 'Reason',
      besideShipped: 'Shipped for this period',
      differs: 'differs from the shipped value',
      sameAsShipped: 'equals the shipped value',
      createdBy: 'created by {{user}} on {{time}}',
      removedBy: 'removed by {{user}} on {{time}}',
      removed: 'removed',
      add: 'Create Override',
      save: 'Save Override',
      validFrom: 'Valid from',
      year: 'Calendar year',
      value: { percent: 'Value in percent', pricePerKwh: 'Value per kWh', years: 'Value in years' },
      valueInvalid: 'Please enter a number.',
      remove: 'Remove',
      removeTitle: 'Remove Override',
      removeConfirm:
        'Remove the Override {{value}} of “{{name}}”? An earlier Override or the shipped value then applies again; without either, the value is missing. The Override stays in the list as removed.',
      years_one: '{{count}} year',
      years_other: '{{count}} years',
    },
    email: 'Email',
    phone: 'Phone',
    website: 'Website',
    contactHint: 'Email, phone and website are printed in the sender block when filled in.',
    logo: 'Logo',
    logoIntro:
      'Optional. The logo is printed above the sender block. PNG and JPEG files of up to 512 KB are accepted.',
    logoAlt: 'Logo of the Operator',
    logoNone: 'No logo is stored.',
    logoFile: 'File for the logo',
    logoFileHint: 'PNG or JPEG, 512 KB at most.',
    logoUpload: 'Upload logo',
    logoReplace: 'Replace logo',
    logoSave: 'Save logo',
    logoRemove: 'Remove logo',
    logoRemoveConfirm:
      'Remove the logo? New Invoices and Charging Receipts then appear without a logo. Issued documents stay unchanged.',
    bank: 'Bank details',
    bankIntro:
      'Optional: an Invoice can be issued without bank details, for example when it is paid in cash. Bank details are printed on Invoices only.',
    accountHolder: 'Account holder',
    accountHolderHint: 'Leave empty if the company name is the account holder.',
    iban: 'IBAN',
    bic: 'BIC',
    bankName: 'Name of the bank',
    payment: 'Payment term',
    paymentTermDays: 'Payment term in days',
    paymentTermHint:
      'A whole number of days from the Invoice date, the same for every Customer. 0 means payable immediately. Without a payment term no Invoice can be issued.',
    footer: 'Footer text',
    footerIntro:
      'The footer text is printed on every document, in the language of the document. This is where the legal details of a registered company go: legal form, seat, register court and number, managing directors. You are responsible for its content.',
    footerTexts: {
      de: 'Footer text for German documents',
      en: 'Footer text for English documents',
    },
    numberRanges: 'Number ranges',
    numberRangesIntro:
      'A number is made of prefix, year and counter, for example RE-2026-0001. The year comes from the document date; if the format contains the year, the counter restarts at 1 every year. A change applies to future numbers only. Numbers are assigned only at Issue.',
    ranges: {
      invoice: 'Invoices (including {{cancellationInvoice}})',
      chargingReceipt: 'Charging Receipts',
    },
    rangeOf: 'Documents',
    changeRange: 'Change number range',
    saveRange: 'Save number range',
    prefix: 'Prefix',
    withYear: 'Year in the number',
    counterDigits: 'Digits of the counter',
    nextCounter: 'Start value',
    nextCounterHint: 'The counter of the next number.',
    nextNumber: 'Next number',
    nextNumberAfterSave: 'Next number after saving:',
  },
  retention: {
    horizon: {
      title: 'Retention horizon',
      intro:
        'Transactions that never reach a document (Unassigned, Dismissed, Held and exempt Transactions, and those of zero quantity) can be purged this many years after the end of the year they started in. The sync ignores Transactions that are older, so that purged Transactions are not copied back from CitrineOS.',
      years: 'Years after the end of the year',
      change: 'Change retention horizon',
      save: 'Save retention horizon',
      syncFrom: 'The sync copies Transactions from',
      hint: 'Default: {{years}} years.',
      limit:
        'At most {{years}} years, the shortest Retention Period: the Transactions of a purged document stay older than the horizon, so the sync never copies them back.',
    },
    purge: {
      title: 'Purge list',
      intro:
        'What has passed its Retention Period or the retention horizon. Nothing is deleted automatically: you select and confirm. A Purge cannot be undone. An open tax assessment or audit can extend the time documents must be kept; check before you purge.',
      empty: 'Nothing has passed its Retention Period or the retention horizon.',
      documents: 'Documents after their Retention Period',
      transactions: 'Transactions on no document, past the retention horizon',
      assignments: 'Ended Assignments nothing refers to',
      exemptions: 'Ended Exemptions nothing refers to',
      select: 'Select',
      selectAll: 'Select all',
      selectNone: 'Select none',
      number: 'Number',
      kind: 'Kind',
      kinds: {
        invoice: 'Invoice',
        cancellationInvoice: '{{cancellationInvoice}}',
        chargingReceipt: 'Charging Receipt',
      },
      issuedOn: 'Date of Issue',
      retainedUntil: 'Retained until',
      customer: 'Customer',
      together: 'only together with {{numbers}}',
      started: 'Start',
      station: 'Station',
      authorization: 'Authorization',
      condition: 'Condition',
      period: 'Period',
      purge: 'Purge selected ({{count}})',
      confirmTitle: 'Purge for good',
      confirm:
        'You are about to delete for good: {{documents}} documents with their PDFs, Deliveries and Transactions, {{transactions}} Transactions on no document, {{assignments}} Assignments and {{exemptions}} Exemptions. Of every document only number, kind, date of Issue, Customer Number and this Purge with your name stay. This cannot be undone.',
      confirmButton: 'Purge now',
      typeWord: 'Type “{{word}}” to confirm',
      word: 'purge',
      done: 'Purged: {{documents}} documents, {{transactions}} Transactions, {{assignments}} Assignments, {{exemptions}} Exemptions, {{customers}} Archived Customers.',
    },
    users: {
      title: 'Users',
      intro:
        'Everyone who has logged in. A User record is created at the first login and cannot be edited here; access is managed in the login provider. A record stays as long as a retained act names it. A User who never performed a recorded act can be deleted.',
      name: 'Name',
      email: 'Email',
      firstLogin: 'First login',
      lastLogin: 'Last login',
      delete: 'Delete',
      deleteTitle: 'Delete User',
      deleteConfirm:
        'Delete the User record of {{name}}? An open session of this User ends. A new record is created if the person logs in again.',
      named: 'named by recorded acts',
    },
  },
  tariffs: {
    intro:
      'A Tariff holds the prices at which Transactions are invoiced. The default Tariff applies to every Assignment that names no other Tariff. Every Tariff has a Price Kind: its prices are gross prices, which include VAT, or net prices, to which VAT is added.',
    priceKind: 'Price Kind',
    priceKinds: { gross: 'Gross prices', net: 'Net prices' },
    priceKindWords: { gross: 'gross', net: 'net' },
    priceKindHint:
      'Gross prices include VAT; VAT is added to net prices. The Price Kind cannot be changed once the Tariff is created. Under a Tax Regime without VAT it has no effect.',
    defaultMakesBothPriceKinds:
      'Through this change the current Assignments of these Customers resolve to Tariffs with gross and with net prices. Each of them gets two Invoices per Billing Period: {{customers}}',
    name: 'Name',
    nameHint: 'The name is for your own overview only. It is printed nowhere.',
    currentPrice: 'Price per kWh today',
    currentFlatFee: 'Flat fee today',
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
    energyPrice: 'Price per kWh ({{kind}}, in {{currency}})',
    energyPriceHint: 'Up to 4 decimals, for example 0.45 or 0.4567. 0 is allowed.',
    flatFee: 'Flat fee per Transaction ({{kind}}, in {{currency}})',
    flatFeeHint: 'Optional, with up to 2 decimals, for example 1.50. Empty means no flat fee.',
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
    deleteConfirm: 'Delete the Tariff “{{name}}” with its prices?',
    deletePriceVersion: 'Delete price',
    deletePriceVersionConfirm:
      'Delete the price {{price}} from {{day}}? From that day the price before it applies again. Without one, the Transactions cannot be priced.',
  },
  run: {
    title: 'Create Drafts for a period',
    intro:
      'The Invoicing run first syncs with CitrineOS, shows what should be fixed beforehand, and then creates one Invoice Draft per Customer with the Uninvoiced Transactions of the period and one Charging Receipt Draft per receipt-only Assignment with its Unreceipted Transactions. None of it runs by itself: only you start it.',
    start: 'Start the Invoicing run',
    syncing: 'Syncing with CitrineOS …',
    syncNotDone:
      'The sync before the Invoicing run did not succeed: Transactions may be missing. You may continue anyway.',
    syncOutcomes: {
      running: 'Another sync was already running.',
      schemaMismatch: 'The sync is stopped: CitrineOS no longer provides everything that is read.',
      failed: 'CitrineOS could not be read.',
    },
    period: 'Period',
    periodChosen: 'Period {{from}} – {{to}}',
    preCheckTitle: 'The following should be fixed before the Drafts are created:',
    preCheckProceed: 'You may create the Drafts anyway.',
    preCheckClean: 'Nothing needs fixing for this period.',
    items: {
      ofArchivedCustomer_one:
        '{{count}} Transaction of an Archived Customer: nothing is created for it.',
      ofArchivedCustomer_other:
        '{{count}} Transactions of Archived Customers: nothing is created for them.',
      unassigned_one: '{{count}} Unassigned Transaction.',
      unassigned_other: '{{count}} Unassigned Transactions.',
      held_one: '{{count}} Held Transaction.',
      held_other: '{{count}} Held Transactions.',
      noPriceVersion_one: '{{count}} Transaction without a price for its start day.',
      noPriceVersion_other: '{{count}} Transactions without a price for their start day.',
      noCostBasisValue_one:
        '{{count}} Transaction without a Cost Basis value: it reaches no Charging Receipt.',
      noCostBasisValue_other:
        '{{count}} Transactions without a Cost Basis value: they reach no Charging Receipt.',
      bareTokenLabel: 'Authorizations without a Label: the document prints the bare token value.',
      noIban_one: '{{count}} Invoice Draft has a positive total, but no IBAN is stored.',
      noIban_other: '{{count}} Invoice Drafts have a positive total, but no IBAN is stored.',
      meteringStatement:
        'Stations with kWh lines on Invoice Drafts whose Metering Statement is not "signed records":',
      receiptMeteringStatement:
        'Stations with lines on Charging Receipt Drafts whose Metering Statement is not stated:',
      taxRegimeSwitch:
        'The Tax Regime switches on {{days}}. These Customers therefore get two Drafts, one up to the day before and one from that day on:',
    },
    fix: {
      ofArchivedCustomer: 'Restore or dismiss',
      unassigned: 'Assign or exempt',
      held: 'Show Transactions',
      noPriceVersion: 'Show Tariffs',
      noCostBasisValue: 'Show Reference Values',
      noIban: 'Enter bank details',
      meteringStatement: 'Set the Metering Statement',
    },
    draftsDue_one: '{{count}} Draft will be created.',
    draftsDue_other: '{{count}} Drafts will be created.',
    nothingDue: 'This period has no Uninvoiced or Unreceipted Transactions that lack a Draft.',
    createDrafts: 'Create Drafts',
    createDraftsAnyway: 'Create Drafts anyway',
    created_one: '{{count}} Draft created.',
    created_other: '{{count}} Drafts created.',
    singleTitle: 'One Customer with a free period',
    createCustomerDrafts: 'Create Drafts for this Customer',
    singleIntro:
      'Creates the Drafts of one Customer for the period: Invoice Drafts for its Uninvoiced Transactions, and Charging Receipt Drafts for the Unreceipted Transactions of its receipt-only Assignments, one per Assignment and Receipt Period.',
    reviewTitle: 'Review and issue Drafts',
    selectDraft: 'Choose a Draft to review it with its preview.',
    missingData: 'data missing',
    kinds: { invoice: 'Invoice', chargingReceipt: 'Charging Receipt' },
    issueAll: 'Issue all',
    issueAllConfirm_one:
      '{{count}} Draft without missing data will be issued. This cannot be undone: each document gets its number and today’s date, and the PDF is stored unchangeably.',
    issueAllConfirm_other:
      '{{count}} Drafts without missing data will be issued, Invoices and Charging Receipts alike. This cannot be undone: each document gets its number and today’s date, and the PDF is stored unchangeably.',
    issueAllSkips_one: '{{count}} Draft with missing data is skipped.',
    issueAllSkips_other: '{{count}} Drafts with missing data are skipped.',
    issueAllNow: 'Issue all for good',
    issuedAll: 'Issued: {{issued}}. Skipped: {{skipped}}.',
    backToList: 'Back to the list',
    previewOf: 'Preview of the Draft for {{name}}',
  },
  documents: {
    filterLabel: 'Filter documents',
    filters: {
      all: 'All',
      invoices: 'Invoices',
      chargingReceipts: 'Charging Receipts',
      open: 'Open',
      toCheck: 'To check',
    },
    empty: 'No issued documents yet.',
    emptyFilter: 'No document matches this filter.',
    number: 'Number',
    type: 'Type',
    types: { invoice: 'Invoice', chargingReceipt: 'Charging Receipt' },
    date: 'Date',
    period: 'Period',
    total: 'Amount',
    issued: 'issued',
  },
  overview: {
    tilesLabel: 'What needs attention',
    tiles: {
      unassignedTransactions: 'Unassigned Transactions',
      heldTransactions: 'Held Transactions',
      draftsToReview: 'Drafts to review',
      openInvoices: 'Open Invoices',
      documentsToCheck: 'Documents to check',
      transactionsOfArchivedCustomers: 'Transactions of Archived Customers',
    },
    recentlyIssued: 'Recently issued documents',
    allDocuments: 'All documents',
  },
  discrepancies: {
    title: 'Discrepancies',
    intro:
      'The current data differs from this document. The document stays unchanged. Correct it, or acknowledge that it stands.',
    badge_one: '{{count}} Discrepancy',
    badge_other: '{{count}} Discrepancies',
    line: 'Line {{position}}',
    oldValue: 'On the document',
    newValue: 'Now',
    noValue: 'no value',
    raisedAt: 'found on {{time}}',
    causes: {
      sync: 'The sync found the Transaction changed in CitrineOS.',
      assignment: 'An Assignment or Exemption was changed.',
      householdPrice: 'The household supplier price was changed.',
    },
    fields: {
      citrineosTransactionId: 'Transaction id',
      authorization: 'Authorization',
      rawToken: 'Token',
      startedAt: 'Start',
      endedAt: 'End',
      meterStartWh: 'Meter reading at start (kWh)',
      meterStopWh: 'Meter reading at end (kWh)',
      citrineosTotalKwh: 'Total according to CitrineOS (kWh)',
      stopReason: 'Stop reason',
      belonging: 'Assignment of the Transaction',
      householdPrice: 'Household supplier price per kWh',
    },
    belonging: {
      unassigned: 'Unassigned',
      exempt: 'Exempt',
      assigned: '{{customer}} ({{number}}), {{billingMode}}',
    },
    note: 'Note (optional)',
    acknowledge: 'Checked, the document stands',
    acknowledged: 'Acknowledged by {{name}}, {{time}}.',
  },
  chargingReceipts: {
    chargingReceipt: 'Charging Receipt',
    ofCustomer: 'Charging Receipts of this Customer',
    ofAssignment: 'Charging Receipts of this Assignment',
    intro:
      'A Charging Receipt is not an invoice: it shows no VAT, creates no payment claim and has no payment status. It covers one receipt-only Assignment and one Receipt Period.',
    create: 'Create Charging Receipt',
    createFor: 'Charging Receipt Draft for {{label}}',
    createIntro:
      'A Draft holds the Transactions of this Assignment that started in the Receipt Period, have a Cost Basis value and are on no other Charging Receipt. A period across a boundary that no Receipt Period may cross gives one Draft for each part.',
    createDraft: 'Create Draft',
    draftsCreated_one: 'One Draft was created.',
    draftsCreated_other:
      '{{count}} Drafts were created: the period crosses a boundary that no Receipt Period may cross.',
    receiptPeriod: 'Receipt Period',
    draftOf: 'Charging Receipt Draft for {{name}}',
    number: 'Receipt number',
    date: 'Receipt date',
    vehicle: 'Vehicle',
    sender: 'Sender',
    recipient: 'Recipient',
    costBasis: 'Cost Basis',
    statutoryValue: '{{year}}: {{price}} per kWh',
    householdPriceFrom: 'from {{day}}: {{price}} per kWh',
    unitPrice: 'Price per kWh',
    amount: 'Amount',
    subtotal: 'Subtotal {{month}}',
    totalQuantity: 'Total quantity',
    total: 'Total',
    noTotal: 'quantities only',
    previewHint:
      'The preview is the real rendering of the Charging Receipt, with a watermark and without a number. It is produced anew each time it is opened.',
    previewOf: 'Preview of the Charging Receipt for {{name}}',
    issueConfirm:
      'Issue cannot be undone: the Charging Receipt gets its number and today’s date, and the PDF is stored unchangeably.',
    blockers: {
      operatorName: 'The company name of the Operator is missing.',
      operatorAddress: 'The address of the Operator is incomplete.',
      customerName: 'The name of the Customer is missing.',
      vehicleReference:
        'The vehicle reference of the Assignment is missing. Enter it on the Customer:',
      blockedLine: 'The Draft has a blocked line. Fix the cause or remove the line from the Draft.',
      referenceValueMissing:
        'The Cost Basis has neither a shipped value nor an Override for the year. The value of another year is not used. Create an Override:',
    },
    missingReferenceValue: '{{name}} {{year}}: a value is missing.',
    blockedNoValue: 'Blocked: the Cost Basis has no value for the start day of the Transaction.',
    refreshHint:
      'In the Receipt Period there are Unreceipted Transactions of this Assignment that are not on the Draft (number: {{count}}).',
    withdrawn: 'withdrawn',
    withdrawnNotice:
      'This Charging Receipt has been withdrawn. It stays stored and can be opened; its PDF is unchanged.',
    withdrawnByUser: 'Withdrawn by',
    withdrawalReason: 'Reason for the Withdrawal',
    replaces: 'Replaces Charging Receipt',
    replacedBy: 'Replaced by Charging Receipt',
    willReplace:
      'Charging Receipt {{number}} of {{date}} for this Assignment and Receipt Period has been withdrawn. This Draft replaces it: when issued, the Charging Receipt names its number and date.',
    withdraw: {
      title: 'Withdraw',
      intro:
        'An issued Charging Receipt is never changed. To correct it, it is withdrawn; its Transactions can then go onto a new Charging Receipt that replaces it.',
      action: 'Withdraw Charging Receipt …',
      confirm:
        'A Withdrawal cannot be undone. It creates no document and no number, and no email is sent: the Charging Receipt is marked as withdrawn, and its Transactions are Unreceipted Transactions again. The recipient learns of it only from the Charging Receipt that replaces this one.',
      reasonHint: 'The reason is stored and printed on no document.',
      now: 'Withdraw for good',
    },
  },
  invoices: {
    createDraft: 'Create Draft',
    customer: 'Customer',
    chooseCustomer: 'Choose a Customer …',
    billingPeriod: 'Billing Period',
    noDrafts: 'No Drafts.',
    draft: 'Draft',
    draftOf: 'Draft for {{name}}',
    number: 'Invoice number',
    invoiceDate: 'Invoice date',
    total: 'Total (gross)',
    includedVat: 'VAT included ({{rate}})',
    net: 'Net amount',
    lines: 'Transactions',
    unitPrice: 'Price per kWh (gross)',
    amount: 'Amount (gross)',
    review: 'Review',
    preview: 'Preview',
    openPreview: 'Open preview',
    previewHint:
      'The preview is the real rendering of the Invoice, with a watermark and without a number. It is made anew every time it is opened.',
    issue: 'Issue',
    issueConfirm:
      'Issue cannot be undone: the Invoice gets its number and today’s date, and the PDF is stored unchangeably.',
    issueNow: 'Issue for good',
    issueBlocked: 'This Draft cannot be issued yet:',
    deleteDraft: 'Delete Draft',
    deleteDraftConfirm:
      'Delete the Draft for {{name}}? Its Transactions stay and can come onto a Draft again.',
    deleteDraftWithLastLine:
      'This is the only Transaction of the Draft for {{name}}. Removing it deletes the Draft. The Transaction stays and can come onto a Draft again.',
    openPdf: 'Open PDF',
    ofCustomer: 'Invoices of this Customer',
    blockers: {
      operatorName: 'The company name of the Operator is missing.',
      operatorAddress: 'The address of the Operator is incomplete.',
      customerAddress: 'The address of the Customer is incomplete.',
      customerName: 'The name of the Customer is missing.',
      paymentTerm: 'The payment term is missing.',
      operatorTaxIdentifier: 'A tax identifier of the Operator is missing ({{identifiers}}).',
      referenceValueMissing:
        'A Reference Value this Draft needs has neither a shipped value nor an Override for the period. Create an Override:',
      twoTaxRegimes:
        'The Tax Regime was changed since this Draft was created: its Transactions now fall under two Tax Regimes. Delete the Draft and create the Drafts for the period again; there will be one per Tax Regime.',
      twoPriceKinds:
        'The Tax Regime was changed since this Draft was created: it now holds Transactions at gross prices and at net prices. Delete the Draft and create the Drafts for the period again; there will be one per Price Kind.',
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
    unitPriceNet: 'Price per kWh (net)',
    flatFeeNet: 'Flat fee (net)',
    amountNet: 'Amount (net)',
    netSum: 'Net sum',
    addedVat: 'plus VAT ({{rate}})',
    netSumAtRate: 'of which at {{rate}} (net)',
    priceKinds: { gross: 'gross prices', net: 'net prices' },
    severalDraftsCreated:
      '{{count}} Drafts were created for this Customer: Invoice Drafts per Tax Regime and Price Kind, Charging Receipt Drafts per Assignment and Receipt Period. Each Draft is reviewed and issued on its own.',
    invoice: 'Invoice',
    issuedByUser: 'Issued by',
    cancelledByUser: 'Cancelled by',
    dueOn: 'Due on',
    cancels: 'Cancels Invoice',
    cancelledBy: 'This Invoice was cancelled: {{cancellationInvoice}} {{number}} of {{date}}.',
    showCancellationInvoice: 'Show: {{cancellationInvoice}}',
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
        'A cancellation cannot be undone: the document that cancels it ({{cancellationInvoice}}) is issued at once with the next Invoice number and today’s date, and the Transactions of this Invoice are uninvoiced again.',
      paidWarning:
        'This Invoice is marked as paid. A refund has to be made outside this application.',
      reasonHint: 'The reason is stored and printed on no document.',
      now: 'Cancel for good',
    },
  },
  delivery: {
    title: 'Delivery',
    intro:
      'Every email and every download is recorded. Only what the mail server answers at send time is known: whether the email arrives, the application never learns.',
    notYetSent: 'Not yet sent',
    download: 'Download',
    send: 'Send by email',
    none: 'No Delivery yet.',
    blocked: {
      cancelled: 'A cancelled Invoice can no longer be emailed. It stays downloadable.',
      withdrawn: 'A withdrawn Charging Receipt can no longer be emailed. It stays downloadable.',
      customerArchived:
        'The documents of an Archived Customer cannot be emailed. They stay downloadable.',
    },
    columns: {
      time: 'Time',
      user: 'User',
      channel: 'Channel',
      recipients: 'Recipients',
      outcome: 'Outcome',
    },
    channels: { email: 'Email', download: 'Download' },
    outcomes: { accepted: 'Handed to the mail server', failed: 'Failed' },
    bcc: 'BCC: {{address}}',
    dialog: {
      title: 'Send {{number}} by email',
      recipients: 'Recipients',
      recipientsHint:
        'Separate several addresses with commas. They hold for this one send only; the address of the Customer stays as it is.',
      noCustomerEmail: 'The Customer has no email address.',
      bccNote: 'A blind copy goes to {{address}}.',
      attachment:
        'The PDF is attached. The text of the email is fixed and in the language of the document.',
      sendNow: 'Send',
      close: 'Close',
    },
    result: {
      accepted: 'Handed to the mail server.',
      failed: 'Sending failed. Answer of the mail server: {{response}}',
    },
    sendAll: {
      title: 'Send all',
      intro:
        'The documents just issued that are not yet sent go out as one email each, to the address of the Customer.',
      action: 'Send all',
      confirm_one: '{{count}} document is emailed now:',
      confirm_other: '{{count}} documents are emailed now:',
      nothingToSend: 'No document of the list has a recipient.',
      downloadOnly: 'no email address: download-only, skipped',
      now: 'Send now',
      sending: 'Sending …',
      done: '{{accepted}} handed to the mail server, {{failed}} failed, {{skipped}} skipped.',
      forget: 'Clear list',
    },
    settings: {
      title: 'Email',
      intro:
        'Documents go to the Customer as the PDF attachment of an email with a fixed text. The sender is {{from}}, with the company name as display name.',
      downloadOnly:
        'This instance has no SMTP settings: documents can only be downloaded. What is set here holds once sending email is set up.',
      replyTo: 'Reply-To address',
      replyToHint: 'Empty: replies go to the sender address.',
      bcc: 'BCC address',
      bccHint: 'Receives a blind copy of every outgoing email.',
      signatures: { de: 'Signature, German', en: 'Signature, English' },
      signatureHint:
        'Empty: a signature is generated from company name, address and Reply-To address.',
      generated: 'Generated signature:',
      save: 'Save email settings',
      testTitle: 'Check sending',
      test: 'Send test email',
      testIntro:
        'The test email goes to your own address, and to the BCC address if one is entered.',
      testAccepted: 'Handed to the mail server, for {{recipient}}.',
      testFailed: 'The test email failed. Answer of the mail server: {{response}}',
    },
  },
}
