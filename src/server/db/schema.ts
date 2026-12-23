import { sql } from 'drizzle-orm'
import {
  bigint,
  boolean,
  check,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgSequence,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { billingModes } from '../../shared/billing-mode.ts'
import type { CostBasisMethod } from '../../shared/cost-basis.ts'
import { type CustomerKind, customerKinds } from '../../shared/customer-kind.ts'
import type { Language } from '../../shared/i18n/index.ts'
import { type MeteringStatement, meteringStatements } from '../../shared/metering-statement.ts'
import { priceKinds } from '../../shared/price-kind.ts'
import type { DiscrepancyCause, DiscrepancyValue } from '../discrepancies/rules.ts'

const instant = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })

/**
 * A User: a person who logs in and acts for the Operator. Created at first
 * login, keyed by issuer and subject; name and email are the values last seen.
 */
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    issuer: text('issuer').notNull(),
    subject: text('subject').notNull(),
    displayName: text('display_name').notNull(),
    email: text('email'),
    firstLoginAt: instant('first_login_at').notNull(),
    lastLoginAt: instant('last_login_at').notNull(),
  },
  (t) => [uniqueIndex('users_issuer_subject_key').on(t.issuer, t.subject)],
)

/**
 * A login session. The browser holds the opaque token; the row is keyed by its
 * SHA-256 hash, so a database dump holds no usable session.
 */
export const sessions = pgTable(
  'sessions',
  {
    tokenHash: text('token_hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Passed as a hint when logout also ends the provider's session. */
    idToken: text('id_token').notNull(),
    createdAt: instant('created_at').notNull(),
    expiresAt: instant('expires_at').notNull(),
  },
  (t) => [index('sessions_expires_at_idx').on(t.expiresAt)],
)

/** A login in flight: what the callback needs to finish the Authorization Code flow. */
export const loginAttempts = pgTable('login_attempts', {
  state: text('state').primaryKey(),
  codeVerifier: text('code_verifier').notNull(),
  nonce: text('nonce').notNull(),
  expiresAt: instant('expires_at').notNull(),
})

/** A calendar day, read and written as `YYYY-MM-DD`. */
const day = (name: string) => date(name, { mode: 'string' })

const bytes = customType<{ data: Buffer }>({ dataType: () => 'bytea' })

export const meteringStatement = pgEnum('metering_statement', meteringStatements)

/**
 * A Station as the sync last saw it in CitrineOS, with its Metering
 * Statement, which is the Operator's and which no sync writes.
 */
export const stations = pgTable(
  'stations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    citrineosId: integer('citrineos_id').notNull().unique(),
    /** CitrineOS's connection name. */
    name: text('name').notNull(),
    protocol: text('protocol'),
    /** One current value; a newly synced Station starts as "not stated". */
    meteringStatement: meteringStatement('metering_statement').notNull().default('notStated'),
    /** The User who last changed the Metering Statement, and when; absent until it is changed. */
    meteringStatementChangedBy: uuid('metering_statement_changed_by').references(() => users.id),
    meteringStatementChangedAt: instant('metering_statement_changed_at'),
  },
  (t) => [
    check(
      'stations_metering_statement_change_check',
      sql`num_nulls(${t.meteringStatementChangedBy}, ${t.meteringStatementChangedAt}) IN (0, 2)`,
    ),
  ],
)

/**
 * The extension's own record of an Authorization the sync has seen. It
 * outlives the Authorization in CitrineOS, with its Assignments.
 */
export const authorizations = pgTable(
  'authorizations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    citrineosId: integer('citrineos_id').notNull().unique(),
    tokenValue: text('token_value').notNull(),
    tokenType: text('token_type'),
    status: text('status'),
    /** The name CitrineOS holds for it, kept current by the sync. */
    citrineosName: text('citrineos_name'),
    /**
     * The Operator's own text for the Label. It wins over the CitrineOS name,
     * no sync writes it, and it is absent rather than blank.
     */
    operatorLabel: text('operator_label'),
  },
  (t) => [
    check(
      'authorizations_operator_label_check',
      sql`${t.operatorLabel} IS NULL OR (${t.operatorLabel} <> '' AND ${t.operatorLabel} = btrim(${t.operatorLabel}))`,
    ),
  ],
)

/**
 * The copy of a finished Transaction (spec section 2.8). Everything a
 * document needs is here; nothing reads CitrineOS live.
 */
export const transactions = pgTable(
  'transactions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    citrineosId: integer('citrineos_id').notNull().unique(),
    /** The id the Station or CitrineOS gave the Transaction in OCPP. */
    citrineosTransactionId: text('citrineos_transaction_id').notNull(),
    citrineosStationId: integer('citrineos_station_id'),
    authorizationId: uuid('authorization_id').references(() => authorizations.id),
    rawToken: text('raw_token'),
    startedAt: instant('started_at').notNull(),
    endedAt: instant('ended_at'),
    /** Whole Wh as the Station reported them. */
    meterStartWh: integer('meter_start_wh'),
    meterStopWh: integer('meter_stop_wh'),
    /** CitrineOS's `totalKwh`, a cross-check only and never a billed quantity. */
    citrineosTotalKwh: doublePrecision('citrineos_total_kwh'),
    stopReason: text('stop_reason'),
    stationName: text('station_name'),
    /** The EVSE of the Station; its id in CitrineOS, not the public one. */
    citrineosEvseId: integer('citrineos_evse_id'),
    /** Its public EVSE ID, where CitrineOS holds one. */
    evseId: text('evse_id'),
    /** Its number at the Station, where the Station has several. */
    evseNumber: integer('evse_number'),
    locationName: text('location_name'),
    locationStreet: text('location_street'),
    locationPostalCode: text('location_postal_code'),
    locationCity: text('location_city'),
    locationCountry: text('location_country'),
  },
  (t) => [
    index('transactions_authorization_started_idx').on(t.authorizationId, t.startedAt),
    // The order of the Transactions list, and its period.
    index('transactions_started_idx').on(t.startedAt, t.citrineosId),
  ],
)

/** Why a sync changed nothing: it failed, or CitrineOS's schema lacks what the adapter reads. */
export type SyncProblem =
  | { kind: 'failed'; at: string; message: string }
  | { kind: 'schemaMismatch'; at: string; missing: string[] }

/** How the sync stands: one row, written by every sync that got the lock. */
export const syncStatus = pgTable(
  'sync_status',
  {
    id: boolean('id').primaryKey().default(true),
    lastSuccessAt: instant('last_success_at'),
    /** Of the latest sync; absent when that one succeeded. */
    problem: jsonb('problem').$type<SyncProblem>(),
  },
  (t) => [check('sync_status_single_row_check', sql`${t.id}`)],
)

export const customerKind = pgEnum('customer_kind', customerKinds)

/** Customer Numbers run from 10001; a sequence never hands a number out again. */
export const customerNumbers = pgSequence('customer_number_seq', { startWith: 10001 })

export const billingMode = pgEnum('billing_mode', billingModes)

/** An identifier of a party under a scheme its Jurisdiction declares. */
export type PartyIdentifier = { scheme: string; value: string }

/** A Customer. A database trigger keeps the Customer Number from ever changing. */
export const customers = pgTable(
  'customers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    customerNumber: integer('customer_number')
      .notNull()
      .unique()
      .default(sql`nextval('customer_number_seq')`),
    kind: customerKind('kind').notNull(),
    /** Of a business: the company name. */
    name: text('name').notNull(),
    /** Of a business only, and optional. */
    contactPerson: text('contact_person').notNull().default(''),
    // The postal address may be empty; an Invoice cannot be issued without it.
    street: text('street').notNull().default(''),
    postalCode: text('postal_code').notNull().default(''),
    city: text('city').notNull().default(''),
    country: text('country').notNull().default(''),
    /**
     * At most one. Its presence is the Operator's statement that the Customer
     * accepts documents by email.
     */
    email: text('email'),
    /** The Billing Mode a new Assignment of the Customer starts with. */
    defaultBillingMode: billingMode('default_billing_mode').notNull().default('invoiced'),
    /** As the Jurisdiction declares them; a private person has none. */
    taxIdentifiers: jsonb('tax_identifiers').$type<PartyIdentifier[]>().notNull().default([]),
    /**
     * The Customer Reference: the Customer's own free text for its Invoices (a
     * cost centre, an order number), empty where it has none.
     */
    customerReference: text('customer_reference').notNull().default(''),
    /**
     * The document language: the one language of the documents issued to the
     * Customer from now on. Issue freezes it on the document.
     */
    documentLanguage: text('document_language').$type<Language>().notNull().default('de'),
    createdAt: instant('created_at').notNull(),
    /**
     * When the Customer became an Archived Customer (spec section 12.1);
     * absent while it is active, and again once it is restored.
     */
    archivedAt: instant('archived_at'),
  },
  (t) => [
    check('customers_document_language_check', sql`${t.documentLanguage} IN ('de', 'en')`),
    check(
      'customers_business_only_check',
      sql`${t.kind} = 'business' OR (${t.contactPerson} = '' AND ${t.taxIdentifiers} = '[]'::jsonb)`,
    ),
    check('customers_email_check', sql`${t.email} IS NULL OR ${t.email} <> ''`),
  ],
)

/**
 * An Assignment: an Authorization belongs to a Customer for a period of whole
 * days. A database trigger keeps the periods of all Assignments and
 * Exemptions of one Authorization from overlapping; another keeps the Billing
 * Mode, the Authorization and the Customer of an Assignment from ever changing.
 */
export const assignments = pgTable(
  'assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    authorizationId: uuid('authorization_id')
      .notNull()
      .references(() => authorizations.id),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    billingMode: billingMode('billing_mode').notNull(),
    /** The Tariff it names; without one the default Tariff applies. */
    tariffId: uuid('tariff_id').references(() => tariffs.id),
    validFrom: day('valid_from').notNull(),
    /** The last day it covers; absent while it is open-ended. */
    validTo: day('valid_to'),
    /**
     * Of a receipt-only Assignment, and of no other: the Cost Basis method
     * from its start on, one of the core's or the code of a statutory one of
     * the Jurisdiction (spec section 2.6).
     */
    costBasisMethod: text('cost_basis_method').$type<CostBasisMethod>(),
    // Free text of a receipt-only Assignment; empty for an invoiced one. A
    // Charging Receipt cannot be issued without the vehicle reference.
    vehicleReference: text('vehicle_reference').notNull().default(''),
    employerName: text('employer_name').notNull().default(''),
    employerAddress: text('employer_address').notNull().default(''),
  },
  (t) => [
    index('assignments_customer_idx').on(t.customerId),
    index('assignments_authorization_idx').on(t.authorizationId),
    check('assignments_period_check', sql`${t.validTo} IS NULL OR ${t.validTo} >= ${t.validFrom}`),
    // A receipt-only Assignment has a Cost Basis and no Tariff, an invoiced
    // one no Cost Basis (ADR 0002).
    check(
      'assignments_cost_basis_check',
      sql`(${t.billingMode} = 'invoiced') = (${t.costBasisMethod} IS NULL)`,
    ),
    check('assignments_tariff_check', sql`${t.billingMode} = 'invoiced' OR ${t.tariffId} IS NULL`),
    check(
      'assignments_receipt_details_check',
      sql`${t.billingMode} <> 'invoiced' OR (${t.vehicleReference} = '' AND ${t.employerName} = '' AND ${t.employerAddress} = '')`,
    ),
  ],
)

/**
 * A change of the Cost Basis method of a receipt-only Assignment: from this
 * day on, the first of a year (the boundary the Jurisdiction sets), another
 * method takes over (spec section 2.6).
 */
export const costBasisChanges = pgTable(
  'cost_basis_changes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    assignmentId: uuid('assignment_id')
      .notNull()
      .references(() => assignments.id, { onDelete: 'cascade' }),
    validFrom: day('valid_from').notNull(),
    method: text('method').$type<CostBasisMethod>().notNull(),
  },
  (t) => [unique('cost_basis_changes_day_key').on(t.assignmentId, t.validFrom)],
)

/**
 * A household supplier price of a receipt-only Assignment: what a kWh costs
 * the household from a day on, as the Operator entered it, in
 * ten-thousandths of the currency unit. It can always be changed.
 */
export const householdPrices = pgTable(
  'household_prices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    assignmentId: uuid('assignment_id')
      .notNull()
      .references(() => assignments.id, { onDelete: 'cascade' }),
    validFrom: day('valid_from').notNull(),
    price: integer('price').notNull(),
  },
  (t) => [
    unique('household_prices_day_key').on(t.assignmentId, t.validFrom),
    check('household_prices_price_check', sql`${t.price} >= 0`),
  ],
)

/**
 * An Exemption: the Transactions of an Authorization are not billed for a
 * period of whole days. The same trigger as for Assignments keeps its period
 * from overlapping any other entry of the Authorization.
 */
export const exemptions = pgTable(
  'exemptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    authorizationId: uuid('authorization_id')
      .notNull()
      .references(() => authorizations.id),
    validFrom: day('valid_from').notNull(),
    /** The last day it covers; absent while it is open-ended. */
    validTo: day('valid_to'),
  },
  (t) => [
    index('exemptions_authorization_idx').on(t.authorizationId),
    check('exemptions_period_check', sql`${t.validTo} IS NULL OR ${t.validTo} >= ${t.validFrom}`),
  ],
)

/**
 * A dismissal: a User excluded a Transaction from billing, with a reason
 * (spec section 2.9). The Transaction is a Dismissed Transaction until a User
 * restores it, which the same row records. A database trigger keeps what is
 * recorded from ever changing: a row is never deleted, and the only change is
 * the one restore.
 */
export const dismissals = pgTable(
  'dismissals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id),
    reason: text('reason').notNull(),
    dismissedBy: uuid('dismissed_by')
      .notNull()
      .references(() => users.id),
    dismissedAt: instant('dismissed_at').notNull(),
    restoredBy: uuid('restored_by').references(() => users.id),
    restoredAt: instant('restored_at'),
  },
  (t) => [
    index('dismissals_transaction_idx').on(t.transactionId),
    // A Transaction is dismissed at most once at a time.
    uniqueIndex('dismissals_one_in_force_key')
      .on(t.transactionId)
      .where(sql`${t.restoredAt} IS NULL`),
    check('dismissals_reason_check', sql`btrim(${t.reason}) <> ''`),
    check('dismissals_restore_check', sql`(${t.restoredBy} IS NULL) = (${t.restoredAt} IS NULL)`),
  ],
)

/**
 * A release: a User accepted the reading difference of a Held Transaction as
 * its quantity (spec section 2.9). It names the readings it accepted and
 * counts only while the copy still has them: readings a later sync brings
 * were accepted by nobody. A database trigger keeps a row from ever being
 * changed or deleted.
 */
export const releases = pgTable(
  'releases',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id),
    meterStartWh: integer('meter_start_wh').notNull(),
    meterStopWh: integer('meter_stop_wh').notNull(),
    releasedBy: uuid('released_by')
      .notNull()
      .references(() => users.id),
    releasedAt: instant('released_at').notNull(),
  },
  (t) => [
    // The same readings of a Transaction are released at most once.
    uniqueIndex('releases_readings_key').on(t.transactionId, t.meterStartWh, t.meterStopWh),
    check('releases_readings_check', sql`${t.meterStopWh} >= ${t.meterStartWh}`),
  ],
)

/** Whether the prices of a Tariff are gross or net; set at creation, never changed (ADR 0003). */
export const priceKind = pgEnum('price_kind', priceKinds)

/**
 * A Tariff. Exactly one is the default at all times: a migration creates it,
 * and a database trigger refuses a commit that leaves none or two. An archived
 * Tariff is hidden from new Assignments and is never the default.
 */
export const tariffs = pgTable(
  'tariffs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    priceKind: priceKind('price_kind').notNull(),
    isDefault: boolean('is_default').notNull().default(false),
    archived: boolean('archived').notNull().default(false),
  },
  (t) => [
    uniqueIndex('tariffs_one_default_key').on(t.isDefault).where(sql`${t.isDefault}`),
    check('tariffs_default_not_archived_check', sql`NOT (${t.isDefault} AND ${t.archived})`),
  ],
)

/**
 * The prices of a Tariff from a given day on. A database trigger keeps a
 * Price Version from changing once a line of an issued Invoice was priced
 * with it; the foreign key of the line keeps it from being deleted.
 */
export const priceVersions = pgTable(
  'price_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tariffId: uuid('tariff_id')
      .notNull()
      .references(() => tariffs.id),
    validFrom: day('valid_from').notNull(),
    /** Per kWh, in the currency unit, with up to 4 decimals. */
    energyPrice: numeric('energy_price', { precision: 10, scale: 4 }).notNull(),
    /** Per Transaction, in whole cents; 0 where there is none. */
    flatFeeCents: integer('flat_fee_cents').notNull().default(0),
  },
  (t) => [
    uniqueIndex('price_versions_tariff_valid_from_key').on(t.tariffId, t.validFrom),
    check('price_versions_price_check', sql`${t.energyPrice} >= 0`),
    check('price_versions_flat_fee_check', sql`${t.flatFeeCents} >= 0`),
  ],
)

/** One text per language the service offers. */
export type TextPerLanguage = { de: string; en: string }

/**
 * A logo of the Operator. A row is never changed: a new logo is a new row,
 * so that an issued document keeps pointing at the one it was issued with.
 */
export const logos = pgTable('logos', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** `image/png` or `image/jpeg`. */
  mediaType: text('media_type').notNull(),
  data: bytes('data').notNull(),
})

/**
 * The Operator's company master data (spec section 6): one row, created by a
 * migration. Every text may be empty; what an Invoice needs is checked at Issue.
 */
export const operator = pgTable(
  'operator',
  {
    id: boolean('id').primaryKey().default(true),
    companyName: text('company_name').notNull().default(''),
    /** A second name line, e.g. the owner of a sole proprietorship. */
    nameLine2: text('name_line_2').notNull().default(''),
    street: text('street').notNull().default(''),
    postalCode: text('postal_code').notNull().default(''),
    city: text('city').notNull().default(''),
    country: text('country').notNull().default(''),
    taxIdentifiers: jsonb('tax_identifiers').$type<PartyIdentifier[]>().notNull().default([]),
    email: text('email').notNull().default(''),
    phone: text('phone').notNull().default(''),
    website: text('website').notNull().default(''),
    logoId: uuid('logo_id').references(() => logos.id),
    /** Empty: the company name is the account holder. */
    accountHolder: text('account_holder').notNull().default(''),
    /** Without spaces, in capitals; empty when the Operator states no account. */
    iban: text('iban').notNull().default(''),
    bic: text('bic').notNull().default(''),
    bankName: text('bank_name').notNull().default(''),
    /** Whole days from the Invoice date to the due date; absent blocks Issue. */
    paymentTermDays: integer('payment_term_days').default(14),
    footerTexts: jsonb('footer_texts')
      .$type<TextPerLanguage>()
      .notNull()
      .default({ de: '', en: '' }),
    // The email settings (spec sections 6 and 8).
    /** Empty: replies go to the From address of the instance. */
    emailReplyTo: text('email_reply_to').notNull().default(''),
    /** An address of the Operator that receives every outgoing email; empty for none. */
    emailBcc: text('email_bcc').notNull().default(''),
    /** One signature per language; an empty one is generated at send time. */
    emailSignatures: jsonb('email_signatures')
      .$type<TextPerLanguage>()
      .notNull()
      .default({ de: '', en: '' }),
  },
  (t) => [
    check('operator_single_row_check', sql`${t.id}`),
    check('operator_payment_term_check', sql`${t.paymentTermDays} >= 0`),
  ],
)

/**
 * The Tax Regime as a dated setting of the Operator (spec section 6): the
 * regime of a row is in force from its day until the next row begins. Before
 * the first row it is the first regime of the Jurisdiction.
 */
export const taxRegimeSettings = pgTable('tax_regime_settings', {
  validFrom: day('valid_from').primaryKey(),
  /** The code of a Tax Regime of the Jurisdiction. */
  taxRegime: text('tax_regime').notNull(),
})

/**
 * An Override (spec section 13.5): the Operator's own dated value, with a
 * reason, that replaces a Reference Value or fills in a missing one. Creating
 * and removing one name the User; a database trigger keeps what is recorded
 * from ever changing: a row is never deleted, and the only change is the one
 * removal.
 */
export const overrides = pgTable(
  'overrides',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** The key of a series of Reference Values of the Jurisdiction. */
    series: text('series').notNull(),
    /**
     * From this day on, until a later Override of the series begins; for a
     * series dated by calendar year, the 1 January of the one year it is for.
     */
    validFrom: day('valid_from').notNull(),
    /** A whole number in the unit of the series: basis points, ten-thousandths of the currency unit, years. */
    value: integer('value').notNull(),
    reason: text('reason').notNull(),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: instant('created_at').notNull(),
    removedBy: uuid('removed_by').references(() => users.id),
    removedAt: instant('removed_at'),
  },
  (t) => [
    // One Override in force per series and day it begins.
    uniqueIndex('overrides_one_in_force_key')
      .on(t.series, t.validFrom)
      .where(sql`${t.removedAt} IS NULL`),
    check('overrides_value_check', sql`${t.value} >= 0`),
    check('overrides_reason_check', sql`btrim(${t.reason}) <> ''`),
    check('overrides_removal_check', sql`(${t.removedBy} IS NULL) = (${t.removedAt} IS NULL)`),
  ],
)

/** A value of an issued document that came from an Override, recorded at Issue and never printed. */
export type OverrideUse = { series: string; overrideId: string; value: number }

export const invoiceState = pgEnum('invoice_state', ['draft', 'issued'])

/** A party as frozen on an issued Invoice. */
export type FrozenParty = {
  name: string
  street: string
  postalCode: string
  city: string
  country: string
}
/** The account the Operator is paid into. */
export type BankDetails = { accountHolder: string; iban: string; bic: string; bankName: string }
/**
 * The seller of the EN 16931 model: the Operator's master data at Issue. An
 * optional text that was not filled in is empty.
 */
export type FrozenSeller = FrozenParty & {
  nameLine2: string
  taxIdentifiers: PartyIdentifier[]
  email: string
  phone: string
  website: string
  /** Absent when the Operator states no IBAN. */
  bank: BankDetails | null
  /** The footer text in the language of the document. */
  footerText: string
}
/**
 * The buyer of the EN 16931 model: the Customer at Issue. An Invoice issued
 * before the contact person and the tax identifiers were frozen holds neither.
 */
export type FrozenBuyer = FrozenParty & {
  customerNumber: number
  kind: CustomerKind
  /** Of a business: its contact person; empty for none. */
  contactPerson?: string
  /** The buyer identifiers of the model, as the Jurisdiction declares them; a private person has none. */
  taxIdentifiers?: PartyIdentifier[]
  /** The Customer Reference, the buyer reference of the model; empty for none. */
  customerReference: string
}
/** A Location as CitrineOS held it; a part it did not hold is empty. */
export type FrozenLocation = FrozenParty
/**
 * A Station as an Invoice names it, once for all of its lines: its name, its
 * Metering Statement, which words the disclosure text, and its Location, which
 * is absent where CitrineOS held none. An Invoice issued before the disclosure
 * text was printed holds no Metering Statement. One issued before ADR 0014 may
 * also hold a `meterSerialNumber`, which is no longer read.
 */
export type FrozenStation = {
  name: string
  meteringStatement: MeteringStatement
  location: FrozenLocation | null
}
/** One entry of the VAT breakdown of the EN 16931 model: a category and a rate. */
export type VatBreakdownEntry = {
  /** UNCL 5305, e.g. `S` for the standard rate. */
  category: string
  rateBasisPoints: number
  netCents: number
  vatCents: number
  grossCents: number
}

/**
 * An Invoice: a Draft, or issued. Everything from `number` to the PDF is
 * absent on a Draft and frozen at Issue; it carries the semantics of EN 16931
 * (ADR 0005). Database triggers keep an issued Invoice, its lines and its PDF
 * from ever changing; only its payment status is a record that can.
 *
 * A Cancellation Invoice is a row of its own that names the Invoice it
 * cancels (ADR 0004). It is issued in the transaction that creates it and
 * repeats what the original froze, with negated amounts. An Invoice is
 * cancelled exactly when such a row names it: the original is not touched.
 */
export const invoices = pgTable(
  'invoices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id),
    state: invoiceState('state').notNull().default('draft'),
    /** The Billing Period, first and last day. */
    periodFrom: day('period_from').notNull(),
    periodTo: day('period_to').notNull(),
    /**
     * The period the User asked for, where the Billing Period is that period
     * cut at a Tax Regime switch (spec section 5.4): a Draft takes in the
     * Transactions that start in it. Absent where it is the Billing Period.
     */
    requestedFrom: day('requested_from'),
    requestedTo: day('requested_to'),
    createdAt: instant('created_at').notNull(),
    /**
     * On a Cancellation Invoice: the Invoice it cancels. An Invoice is
     * cancelled once at most, and a Cancellation Invoice never (a trigger).
     */
    // No foreign key: the Invoice may be purged first, and its stub keeps the id.
    cancelsInvoiceId: uuid('cancels_invoice_id').unique(),
    /** Why the User cancelled; on a Cancellation Invoice only, never printed. */
    cancellationReason: text('cancellation_reason'),
    /**
     * The payment status of an issued Invoice: paid on this day, or open
     * while absent. Set by hand and reversible; it names no User.
     */
    paidOn: day('paid_on'),
    /** A note on the payment; empty for none, and without a paid date. */
    paymentNote: text('payment_note').notNull().default(''),

    number: text('number').unique(),
    /** The document date. */
    issuedOn: day('issued_on'),
    issuedAt: instant('issued_at'),
    issuedBy: uuid('issued_by').references(() => users.id),
    jurisdiction: text('jurisdiction'),
    /** The time zone that decided every day and printed time of the document. */
    timeZone: text('time_zone'),
    /** ISO 4217. */
    currency: text('currency'),
    /**
     * The one language of the document: the document language of the Customer
     * at Issue and, on a Cancellation Invoice, the language of the Invoice it
     * cancels.
     */
    language: text('language').$type<Language>(),
    taxRegime: text('tax_regime'),
    /**
     * The one frozen value a Draft carries too: the Price Kind it lies
     * within, where its Tax Regime has VAT (spec section 7.1). Absent on a
     * Draft under a regime without VAT, which is not split; at Issue such an
     * Invoice freezes gross, since the entered price is the price.
     */
    priceKind: priceKind('price_kind'),
    seller: jsonb('seller').$type<FrozenSeller>(),
    /** The Operator's logo at Issue, where there was one. */
    logoId: uuid('logo_id').references(() => logos.id),
    /**
     * The payment term at Issue, in whole days from the Invoice date. Absent
     * on an Invoice issued before the payment term existed.
     */
    paymentTermDays: integer('payment_term_days'),
    /**
     * The due date: the Invoice date plus the payment term. Absent on an
     * Invoice issued before the payment term existed.
     */
    dueOn: day('due_on'),
    /**
     * The Stations of the lines, each once with its Location. Absent on an
     * Invoice issued before the Location was printed.
     */
    stations: jsonb('stations').$type<FrozenStation[]>(),
    buyer: jsonb('buyer').$type<FrozenBuyer>(),
    totalGrossCents: integer('total_gross_cents'),
    totalVatCents: integer('total_vat_cents'),
    totalNetCents: integer('total_net_cents'),
    vatBreakdown: jsonb('vat_breakdown').$type<VatBreakdownEntry[]>(),
    /**
     * Which values came from an Override; empty where none did. Absent on an
     * Invoice issued before Overrides existed.
     */
    overridesUsed: jsonb('overrides_used').$type<OverrideUse[]>(),
    /** The original: rendered once at Issue and never again. */
    pdf: bytes('pdf'),
    pdfSha256: text('pdf_sha256'),
  },
  (t) => [
    index('invoices_customer_idx').on(t.customerId),
    check('invoices_period_check', sql`${t.periodTo} >= ${t.periodFrom}`),
    check('invoices_language_check', sql`${t.language} IN ('de', 'en')`),
    check(
      'invoices_requested_period_check',
      sql`(${t.requestedFrom} IS NULL) = (${t.requestedTo} IS NULL) AND ${t.requestedTo} >= ${t.requestedFrom}`,
    ),
    check(
      'invoices_state_check',
      sql`CASE ${t.state}
        WHEN 'draft' THEN num_nonnulls(${t.number}, ${t.issuedOn}, ${t.issuedAt}, ${t.issuedBy}, ${t.jurisdiction}, ${t.timeZone}, ${t.currency}, ${t.language}, ${t.taxRegime}, ${t.seller}, ${t.logoId}, ${t.paymentTermDays}, ${t.dueOn}, ${t.stations}, ${t.buyer}, ${t.totalGrossCents}, ${t.totalVatCents}, ${t.totalNetCents}, ${t.vatBreakdown}, ${t.overridesUsed}, ${t.pdf}, ${t.pdfSha256}) = 0
        ELSE num_nulls(${t.number}, ${t.issuedOn}, ${t.issuedAt}, ${t.issuedBy}, ${t.jurisdiction}, ${t.timeZone}, ${t.currency}, ${t.language}, ${t.taxRegime}, ${t.priceKind}, ${t.seller}, ${t.buyer}, ${t.totalGrossCents}, ${t.totalVatCents}, ${t.totalNetCents}, ${t.vatBreakdown}, ${t.pdf}, ${t.pdfSha256}) = 0
      END`,
    ),
    check(
      'invoices_cancellation_check',
      sql`(${t.cancelsInvoiceId} IS NULL) = (${t.cancellationReason} IS NULL) AND ${t.cancelsInvoiceId} <> ${t.id}`,
    ),
    // A Draft and a Cancellation Invoice have no payment status.
    check(
      'invoices_payment_check',
      sql`(${t.paidOn} IS NULL OR (${t.state} = 'issued' AND ${t.cancelsInvoiceId} IS NULL)) AND (${t.paymentNote} = '' OR ${t.paidOn} IS NOT NULL)`,
    ),
  ],
)

/**
 * A line of an Invoice: one Transaction. On a Draft the line names its
 * Transaction only and is priced whenever it is shown; Issue freezes
 * everything from `position` on.
 *
 * A line holds its Transaction until it is released: a Transaction is held by
 * at most one line, so it is on at most one Invoice that is a Draft or issued
 * and not cancelled (spec section 2.10). A cancellation releases the lines of
 * the original; the lines of a Cancellation Invoice never hold.
 */
export const invoiceLines = pgTable(
  'invoice_lines',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    invoiceId: uuid('invoice_id')
      .notNull()
      .references(() => invoices.id, { onDelete: 'cascade' }),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id),
    /** Whether the line no longer holds its Transaction, which is free for another Invoice. */
    released: boolean('released').notNull().default(false),

    position: integer('position'),
    startedAt: instant('started_at'),
    endedAt: instant('ended_at'),
    stationName: text('station_name'),
    evseId: text('evse_id'),
    evseNumber: integer('evse_number'),
    /** The Label of the Authorization at Issue. */
    label: text('label'),
    meterStartWh: integer('meter_start_wh'),
    meterStopWh: integer('meter_stop_wh'),
    quantity: numeric('quantity', { precision: 12, scale: 3 }),
    /** UN/ECE Recommendation 20, e.g. `KWH`. */
    unitCode: text('unit_code'),
    unitPrice: numeric('unit_price', { precision: 10, scale: 4 }),
    /** The flat fee of the Transaction; 0 where its Price Version has none. */
    flatFeeCents: integer('flat_fee_cents'),
    priceVersionId: uuid('price_version_id').references(() => priceVersions.id),
    vatCategory: text('vat_category'),
    vatRateBasisPoints: integer('vat_rate_basis_points'),
    amountCents: integer('amount_cents'),
  },
  (t) => [
    index('invoice_lines_invoice_idx').on(t.invoiceId),
    uniqueIndex('invoice_lines_holds_transaction_key')
      .on(t.transactionId)
      .where(sql`NOT ${t.released}`),
  ],
)

/**
 * The format of a number range (spec section 5.3): one row per range, created
 * by a migration. `range` is `invoice` (Invoices with Cancellation Invoices)
 * or `chargingReceipt`.
 */
export const numberRanges = pgTable(
  'number_ranges',
  {
    range: text('range').primaryKey(),
    prefix: text('prefix').notNull(),
    /** Whether the number carries the year of the document date. */
    withYear: boolean('with_year').notNull(),
    counterDigits: integer('counter_digits').notNull(),
  },
  (t) => [check('number_ranges_digits_check', sql`${t.counterDigits} BETWEEN 1 AND 10`)],
)

/**
 * The last counter a range handed out per series: the year of the document
 * date where the format carries the year, otherwise 0.
 */
export const numberCounters = pgTable(
  'number_counters',
  {
    range: text('range')
      .notNull()
      .references(() => numberRanges.range),
    series: integer('series').notNull(),
    lastCounter: integer('last_counter').notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.range, t.series] }),
    check('number_counters_counter_check', sql`${t.lastCounter} >= 0`),
  ],
)

export const chargingReceiptState = pgEnum('charging_receipt_state', ['draft', 'issued'])

/**
 * The issuer of a Charging Receipt: the Operator's master data at Issue,
 * without tax identifiers and bank details, which a Charging Receipt never
 * shows. An optional text that was not filled in is empty.
 */
export type FrozenIssuer = FrozenParty & {
  nameLine2: string
  email: string
  phone: string
  website: string
  /** The footer text in the language of the document. */
  footerText: string
}
/**
 * The Customer at Issue, as a Charging Receipt names it; the address may be
 * empty. A Charging Receipt issued before the contact person was frozen holds
 * none.
 */
export type FrozenCustomer = FrozenParty & {
  customerNumber: number
  /** Of a business: its contact person; empty for none. */
  contactPerson?: string
}
/**
 * A Station as a Charging Receipt names it, once for all of its lines: its
 * name and its Metering Statement, which words the disclosure text. No
 * Location.
 */
export type FrozenReceiptStation = Omit<FrozenStation, 'location'>
/**
 * What the Cost Basis block of a Charging Receipt states: the method of the
 * Receipt Period and, by method, the statutory value of its year or every
 * household supplier price that applies in it. Quantity only has neither.
 */
export type FrozenCostBasis = {
  method: CostBasisMethod
  /** Of a statutory method: the year and its value per kWh, in ten-thousandths of the currency unit. */
  statutory: { year: number; valueE4: number } | null
  /** Of the household supplier price: the prices per kWh with their valid-from days. */
  householdPrices: { validFrom: string; priceE4: number }[]
}

/**
 * A Charging Receipt: a Draft, or issued (spec section 5.6, ADR 0006). It
 * covers one receipt-only Assignment and one Receipt Period. Everything from
 * `number` to the PDF is absent on a Draft and frozen at Issue. Database
 * triggers keep an issued Charging Receipt, its lines and its PDF from ever
 * changing. It has no Tax Regime, no payment status and no due date.
 *
 * An issued Charging Receipt is withdrawn, once and for good, by the record
 * of its Withdrawal: the time, the User and the reason. That record is the
 * only thing ever added to an issued Charging Receipt; the document itself
 * stays as it was issued.
 */
export const chargingReceipts = pgTable(
  'charging_receipts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    assignmentId: uuid('assignment_id')
      .notNull()
      .references(() => assignments.id),
    state: chargingReceiptState('state').notNull().default('draft'),
    /** The Receipt Period, first and last day. */
    periodFrom: day('period_from').notNull(),
    periodTo: day('period_to').notNull(),
    createdAt: instant('created_at').notNull(),

    number: text('number').unique(),
    /** The document date. */
    issuedOn: day('issued_on'),
    issuedAt: instant('issued_at'),
    issuedBy: uuid('issued_by').references(() => users.id),
    jurisdiction: text('jurisdiction'),
    /** The time zone that decided every day and printed time of the document. */
    timeZone: text('time_zone'),
    /** ISO 4217. */
    currency: text('currency'),
    /** The one language of the document: the document language of the Customer at Issue. */
    language: text('language').$type<Language>(),
    issuer: jsonb('issuer').$type<FrozenIssuer>(),
    /** The Operator's logo at Issue, where there was one. */
    logoId: uuid('logo_id').references(() => logos.id),
    customer: jsonb('customer').$type<FrozenCustomer>(),
    // Of the Assignment at Issue. The employer is empty where it names none.
    vehicleReference: text('vehicle_reference'),
    employerName: text('employer_name'),
    employerAddress: text('employer_address'),
    costBasis: jsonb('cost_basis').$type<FrozenCostBasis>(),
    /** The Stations of the lines, each once. */
    stations: jsonb('stations').$type<FrozenReceiptStation[]>(),
    /** The sum of the line amounts, gross; absent with quantity only, which has no money total. */
    totalCents: integer('total_cents'),
    /** Which values came from an Override; empty where none did. */
    overridesUsed: jsonb('overrides_used').$type<OverrideUse[]>(),
    /** The original: rendered once at Issue and never again. */
    pdf: bytes('pdf'),
    pdfSha256: text('pdf_sha256'),
    /**
     * On a replacement: the withdrawn Charging Receipt it replaces, set at
     * Issue. A withdrawn Charging Receipt is replaced at most once.
     */
    // No foreign key: the withdrawn one may be purged first, and its stub keeps the id.
    replacesChargingReceiptId: uuid('replaces_charging_receipt_id').unique(),

    // The Withdrawal: absent until a User withdraws the issued Charging Receipt.
    withdrawnAt: instant('withdrawn_at'),
    withdrawnBy: uuid('withdrawn_by').references(() => users.id),
    /** Why the User withdrew it; printed nowhere. */
    withdrawalReason: text('withdrawal_reason'),
  },
  (t) => [
    index('charging_receipts_assignment_idx').on(t.assignmentId),
    // Only an issued Charging Receipt replaces one or is withdrawn, and a Withdrawal is complete.
    check(
      'charging_receipts_withdrawal_check',
      sql`num_nonnulls(${t.withdrawnAt}, ${t.withdrawnBy}, ${t.withdrawalReason}) IN (0, 3)
        AND (${t.withdrawalReason} IS NULL OR btrim(${t.withdrawalReason}) <> '')
        AND (${t.state} = 'issued' OR num_nonnulls(${t.withdrawnAt}, ${t.replacesChargingReceiptId}) = 0)
        AND ${t.replacesChargingReceiptId} <> ${t.id}`,
    ),
    check('charging_receipts_period_check', sql`${t.periodTo} >= ${t.periodFrom}`),
    check('charging_receipts_language_check', sql`${t.language} IN ('de', 'en')`),
    check(
      'charging_receipts_state_check',
      sql`CASE ${t.state}
        WHEN 'draft' THEN num_nonnulls(${t.number}, ${t.issuedOn}, ${t.issuedAt}, ${t.issuedBy}, ${t.jurisdiction}, ${t.timeZone}, ${t.currency}, ${t.language}, ${t.issuer}, ${t.logoId}, ${t.customer}, ${t.vehicleReference}, ${t.employerName}, ${t.employerAddress}, ${t.costBasis}, ${t.stations}, ${t.totalCents}, ${t.overridesUsed}, ${t.pdf}, ${t.pdfSha256}) = 0
        ELSE num_nulls(${t.number}, ${t.issuedOn}, ${t.issuedAt}, ${t.issuedBy}, ${t.jurisdiction}, ${t.timeZone}, ${t.currency}, ${t.language}, ${t.issuer}, ${t.customer}, ${t.vehicleReference}, ${t.employerName}, ${t.employerAddress}, ${t.costBasis}, ${t.stations}, ${t.overridesUsed}, ${t.pdf}, ${t.pdfSha256}) = 0
      END`,
    ),
  ],
)

/**
 * A line of a Charging Receipt: one Transaction. On a Draft the line names
 * its Transaction only and is valued whenever it is shown; Issue freezes
 * everything from `position` on. With quantity only it has neither price nor
 * amount.
 *
 * A line holds its Transaction until it is released: a Transaction is held by
 * at most one line, so it is on at most one Charging Receipt that is a Draft
 * or issued and not withdrawn (spec section 2.10). A database trigger keeps a
 * Transaction from being held by a line of an Invoice and a line of a
 * Charging Receipt at once. The Withdrawal of its Charging Receipt releases a
 * line, and nothing else does.
 */
export const chargingReceiptLines = pgTable(
  'charging_receipt_lines',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    chargingReceiptId: uuid('charging_receipt_id')
      .notNull()
      .references(() => chargingReceipts.id, { onDelete: 'cascade' }),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id),
    /** Whether the line no longer holds its Transaction, which is free for another Charging Receipt. */
    released: boolean('released').notNull().default(false),

    position: integer('position'),
    startedAt: instant('started_at'),
    endedAt: instant('ended_at'),
    stationName: text('station_name'),
    evseId: text('evse_id'),
    evseNumber: integer('evse_number'),
    /** The Label of the Authorization at Issue. */
    label: text('label'),
    meterStartWh: integer('meter_start_wh'),
    meterStopWh: integer('meter_stop_wh'),
    quantity: numeric('quantity', { precision: 12, scale: 3 }),
    /** UN/ECE Recommendation 20, e.g. `KWH`. */
    unitCode: text('unit_code'),
    /** Per kWh, gross; absent with quantity only. */
    unitPrice: numeric('unit_price', { precision: 10, scale: 4 }),
    /** Gross; absent with quantity only. */
    amountCents: integer('amount_cents'),
  },
  (t) => [
    index('charging_receipt_lines_receipt_idx').on(t.chargingReceiptId),
    uniqueIndex('charging_receipt_lines_holds_transaction_key')
      .on(t.transactionId)
      .where(sql`NOT ${t.released}`),
    check(
      'charging_receipt_lines_amount_check',
      sql`(${t.unitPrice} IS NULL) = (${t.amountCents} IS NULL)`,
    ),
  ],
)

export const deliveryChannel = pgEnum('delivery_channel', ['email', 'download'])
/** What the mail server said at send time: it accepted the message, or the attempt failed. */
export const deliveryOutcome = pgEnum('delivery_outcome', ['accepted', 'failed'])

/**
 * A Delivery: one recorded attempt to hand an issued document to its
 * Customer, by email or by download (spec section 8). A document can have
 * many. Each names the User and the time; an emailed one also holds the
 * recipients actually used, the outcome, the server's response and the
 * message ID. A database trigger keeps a row from ever being changed or
 * deleted, and from naming a Draft.
 */
export const deliveries = pgTable(
  'deliveries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** The order the attempts were recorded in: several can fall into one instant. */
    sequence: bigint('sequence', { mode: 'number' }).notNull().generatedAlwaysAsIdentity(),
    // The document: an Invoice or Cancellation Invoice, or a Charging Receipt.
    invoiceId: uuid('invoice_id').references(() => invoices.id),
    chargingReceiptId: uuid('charging_receipt_id').references(() => chargingReceipts.id),
    channel: deliveryChannel('channel').notNull(),
    attemptedAt: instant('attempted_at').notNull(),
    attemptedBy: uuid('attempted_by')
      .notNull()
      .references(() => users.id),
    /** Of an email: the addresses it was sent to. */
    recipients: jsonb('recipients').$type<string[]>(),
    /** Of an email: the Operator's BCC address, where one was set. */
    bcc: text('bcc'),
    outcome: deliveryOutcome('outcome'),
    /** Of an email: what the mail server answered, or why it could not be reached. */
    serverResponse: text('server_response'),
    messageId: text('message_id'),
  },
  (t) => [
    index('deliveries_invoice_idx').on(t.invoiceId),
    index('deliveries_charging_receipt_idx').on(t.chargingReceiptId),
    check(
      'deliveries_document_check',
      sql`num_nonnulls(${t.invoiceId}, ${t.chargingReceiptId}) = 1`,
    ),
    check(
      'deliveries_channel_check',
      sql`CASE ${t.channel}
        WHEN 'download' THEN num_nonnulls(${t.recipients}, ${t.bcc}, ${t.outcome}, ${t.serverResponse}, ${t.messageId}) = 0
        ELSE num_nulls(${t.recipients}, ${t.outcome}, ${t.serverResponse}, ${t.messageId}) = 0
          AND jsonb_typeof(${t.recipients}) = 'array' AND jsonb_array_length(${t.recipients}) > 0
      END`,
    ),
  ],
)

/**
 * A Discrepancy: a recorded difference between a line of an issued document
 * and the current data, with the old value, the new value and its cause
 * (spec section 5.9). It is on a line of an Invoice or of a Charging Receipt
 * and never changes the document. It has ended once `endedAt` is set: its
 * document was cancelled or withdrawn, or the data returned to what the
 * document says. An acknowledgement names the User and the time.
 */
export const discrepancies = pgTable(
  'discrepancies',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    invoiceLineId: uuid('invoice_line_id').references(() => invoiceLines.id, {
      onDelete: 'cascade',
    }),
    chargingReceiptLineId: uuid('charging_receipt_line_id').references(
      () => chargingReceiptLines.id,
      { onDelete: 'cascade' },
    ),
    cause: text('cause').$type<DiscrepancyCause>().notNull(),
    /** What differs: a compared field of the Transaction, `belonging` or `householdPrice`. */
    field: text('field').notNull(),
    /** What the document says; absent where it says nothing. */
    oldValue: jsonb('old_value').$type<DiscrepancyValue>(),
    /** What the current data says; absent where it says nothing. */
    newValue: jsonb('new_value').$type<DiscrepancyValue>(),
    raisedAt: instant('raised_at').notNull(),
    acknowledgedAt: instant('acknowledged_at'),
    acknowledgedBy: uuid('acknowledged_by').references(() => users.id),
    /** The User's note on the acknowledgement; empty for none. */
    acknowledgementNote: text('acknowledgement_note').notNull().default(''),
    endedAt: instant('ended_at'),
  },
  (t) => [
    index('discrepancies_invoice_line_idx').on(t.invoiceLineId),
    index('discrepancies_charging_receipt_line_idx').on(t.chargingReceiptLineId),
    // At most one open Discrepancy per line, cause and field.
    uniqueIndex('discrepancies_open_invoice_line_key')
      .on(t.invoiceLineId, t.cause, t.field)
      .where(sql`${t.endedAt} IS NULL AND ${t.acknowledgedAt} IS NULL`),
    uniqueIndex('discrepancies_open_charging_receipt_line_key')
      .on(t.chargingReceiptLineId, t.cause, t.field)
      .where(sql`${t.endedAt} IS NULL AND ${t.acknowledgedAt} IS NULL`),
    check(
      'discrepancies_line_check',
      sql`num_nonnulls(${t.invoiceLineId}, ${t.chargingReceiptLineId}) = 1`,
    ),
    check('discrepancies_cause_check', sql`${t.cause} IN ('sync', 'assignment', 'householdPrice')`),
    check(
      'discrepancies_acknowledgement_check',
      sql`(${t.acknowledgedAt} IS NULL) = (${t.acknowledgedBy} IS NULL) AND (${t.acknowledgementNote} = '' OR ${t.acknowledgedAt} IS NOT NULL)`,
    ),
  ],
)

/**
 * The retention horizon (spec section 12.3): how many years after the end of
 * the year it started in a Transaction on no document may be purged, and from
 * when on the sync ignores it. One row; while there is none it is 3 years.
 */
export const retentionHorizon = pgTable(
  'retention_horizon',
  {
    id: boolean('id').primaryKey().default(true),
    years: integer('years').notNull(),
  },
  (t) => [
    check('retention_horizon_single_row_check', sql`${t.id}`),
    check('retention_horizon_years_check', sql`${t.years} BETWEEN 0 AND 99`),
  ],
)

/** The years of the retention horizon while the Operator has set none. */
export const DEFAULT_RETENTION_HORIZON_YEARS = 3

/**
 * The stub of a purged document (spec section 12.4, ADR 0010): what stays
 * for good once a Purge removed the document, its PDF and its data. It holds
 * the number, the kind of document, the date of Issue, the Customer Number
 * and the Purge with its User and time, and nothing else about the Customer.
 * It keeps the id of the document, so that a remaining document that names
 * the purged one still resolves. A database trigger keeps a stub from ever
 * being changed or deleted.
 */
export const documentStubs = pgTable(
  'document_stubs',
  {
    id: uuid('id').primaryKey(),
    number: text('number').notNull().unique(),
    kind: text('kind').$type<'invoice' | 'cancellationInvoice' | 'chargingReceipt'>().notNull(),
    issuedOn: day('issued_on').notNull(),
    customerNumber: integer('customer_number').notNull(),
    purgedBy: uuid('purged_by')
      .notNull()
      .references(() => users.id),
    purgedAt: instant('purged_at').notNull(),
  },
  (t) => [
    check(
      'document_stubs_kind_check',
      sql`${t.kind} IN ('invoice', 'cancellationInvoice', 'chargingReceipt')`,
    ),
  ],
)
