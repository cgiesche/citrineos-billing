# CitrineOS Billing: specification for v1

This document writes every closed decision of the wayfinding map [Map: CitrineOS billing extension](https://github.com/cgiesche/citrineos-billing/issues/1) into one place. It is the input for cutting implementation issues.

- **Vocabulary** is defined in [`CONTEXT.md`](../CONTEXT.md) and used here without redefinition.
- **Hard-to-reverse decisions** are recorded in [`docs/adr/`](adr/). Where this document and an ADR differ, the ADR holds and this document is wrong.
- **Detail and reasoning** for each section sit in the resolution of the map ticket named at the section's head.
- Section 20 lists the points the closed decisions contradict each other on or leave open. They are **not settled here**; each has a ticket.
- Section 21 lists the small choices made while assembling, under the mandate the tickets gave to spec assembly. They are the Operator's to overturn.
- Legal content is fact-finding by non-lawyers as of 2026-12-10. It is not legal or tax advice; the Operator confirms it with a tax advisor.

## 1. Purpose and scope

A single-Operator, self-hosted service next to one CitrineOS server. It copies finished Transactions from CitrineOS, lets the Operator attribute them to Customers, prices them, and issues PDF Invoices and Charging Receipts that are emailed or downloaded. The web UI is for Users acting for the Operator only, on desktop and phone, in German and English.

Scale: tens of Customers are the expected case, not a limit. Lists and pages stay usable with hundreds of Customers and tens of thousands of Transactions (section 14.4). Flows are simple, every document is reviewed by a person before it is issued and before it is sent, and there is no batch machinery.

### In scope

1. Customer management, with archiving instead of deletion once documents exist.
2. Assignments of Authorizations to Customers, Exemptions, and handling of Unassigned, Held and Dismissed Transactions.
3. Tariffs with Price Versions for invoiced Assignments; a Cost Basis for receipt-only Assignments.
4. Invoices, Cancellation Invoices and Charging Receipts as PDFs, with Draft, Issue and correction.
5. Email Delivery over SMTP and download.
6. Manual payment status on Invoices.
7. Bookkeeping Export, per-Customer data export, Retention Periods and Purge.
8. A Jurisdiction seam with Germany as its only occupant.
9. OIDC login against any standards-compliant provider.

### Out of scope

- E-invoice output (ZUGFeRD, XRechnung) and PDF/A archiving.
- Signed meter values: not ingested, stored or handed out. The system is not a calibration-law-compliant billing chain (section 17).
- Partial correction documents.
- A Customer login or portal.
- Payment collection, bank reconciliation and dunning.
- Multi-tenancy.
- Jurisdictions other than Germany (only the ability to add them).
- CitrineOS tariffs and `totalCost`: never read.
- DATEV and other tax-advisor formats.
- Writing to CitrineOS.
- The Operator's own data-protection paperwork (privacy notice, record of processing).

## 2. Domain model

Tickets: [Customer and Authorization mapping model](https://github.com/cgiesche/citrineos-billing/issues/7), [Pricing model](https://github.com/cgiesche/citrineos-billing/issues/8), [Transaction ingestion from CitrineOS](https://github.com/cgiesche/citrineos-billing/issues/11), [Station requirements for kWh billing](https://github.com/cgiesche/citrineos-billing/issues/21). ADRs 0001, 0002.

Money is stored as integer cents (unit prices with up to 4 decimals of the currency unit), quantities as exact decimals. One currency per instance, given by the Jurisdiction.

### 2.1 Customer

- Kind: private person or business.
- Name (business: company name plus optional contact person).
- Postal address with country. Mandatory for issuing an Invoice, optional for a Charging Receipt.
- Email address: at most one, optional. Its presence is the Operator's statement that the Customer accepts documents by email; there is no consent flag.
- Document language: German or English.
- Default Billing Mode, used as the default of new Assignments.
- Tax identifiers as the Jurisdiction declares them (Germany: an optional VAT ID for businesses only). The core stores a generic list of labelled identifiers.
- **Customer Reference**: optional free text for either kind (a cost centre, an order number, "Ihr Zeichen"). Printed on Invoices and Cancellation Invoices only; it is the buyer reference of the EN 16931 model.
- No phone, bank details or birth date. No vehicle.
- **Customer Number**: assigned by the system when the Customer is created, a plain running number starting at 10001. Not configurable, not editable, never handed out again: the number of a deleted Customer stays unused. It is the only Customer identifier that leaves the system; it is not a debtor account number.
- State: active or archived (section 12).

### 2.2 Authorization

The extension keeps its own record of every Authorization the sync has seen: CitrineOS id, token value, token type, status. The record survives deletion or change in CitrineOS, with its Assignments. It also holds two optional texts: the name CitrineOS holds for the Authorization, kept current by the sync, and the Operator's own text.

The **Label** is what is shown and printed: the Operator's own text where given, otherwise the CitrineOS name, otherwise the token value.

- The Operator's text wins. A sync never overwrites it; clearing it brings the CitrineOS name back.
- It is a plain editable field: no date, no reason, no User recorded. It is not an Override.
- The Label is one text, not translated, printed unchanged on German and English documents.
- Drafts show the current Label. Issue freezes it on the document line, whichever source it came from; a later rename in either system never touches an issued document.

### 2.3 Assignment

- One Authorization, one Customer, a period of whole days (valid-from and valid-to inclusive, valid-to optional), one Billing Mode.
- Valid-from may lie in the past and defaults to the day of the Authorization's first Transaction. An Assignment can exist before the first Transaction.
- The periods of all Assignments and Exemptions of one Authorization must not overlap: on any day an Authorization is assigned, exempt, or neither.
- A Transaction is attributed through the Assignment covering its start day.
- The Billing Mode is fixed for the life of the Assignment. Switching means ending it and starting a new one.
- Invoiced Assignment: optional Tariff; without one the default Tariff applies. The Tariff can be changed at any time and affects only Transactions not on an issued document.
- Receipt-only Assignment: a Cost Basis (2.6) and free text for vehicle reference (mandatory for Issue) and employer name and address (optional). No Tariff.
- Editing an Assignment affects only Transactions not on an issued document. Once a Transaction is on an issued document its Customer is frozen.
- Deletion is possible only while none of its Transactions is on an issued document. Afterwards it can only be ended, no earlier than the last such Transaction.
- There is no reassignment of a single Transaction to another Customer.

### 2.4 Exemption

One Authorization and a period of whole days during which its Transactions are not billed. Same overlap rule as Assignments.

### 2.5 Tariff and Price Version

- A Tariff is a named, reusable price list. Exactly one is the default. Prices attach to nothing else (no price per Station, Location, Customer or Authorization).
- Each Tariff has a Price Kind: its prices are gross or net; gross is the default. The Price Kind is set when the Tariff is created and cannot be changed afterwards; a wrongly created Tariff is deleted or replaced by a new one. A net Tariff on an Assignment of a private Customer is allowed with a warning.
- A Tariff holds Price Versions, each valid from a whole day: an energy price per kWh (up to 4 decimals) and an optional flat fee per Transaction (whole cents). No time-based fee and no monthly fee in v1; the model leaves room for more components.
- A Price Version cannot be edited once a Transaction priced with it is on an issued document.
- A Tariff can be deleted while no issued document used it, afterwards only archived (hidden from new Assignments). Renaming is always allowed; the name is never printed.
- "Tariff" always means this price list. CitrineOS's is written "CitrineOS tariff".

### 2.6 Cost Basis

Carried by a receipt-only Assignment. Methods:

| Method | Owner | Value |
| --- | --- | --- |
| Household supplier price | Core | A price per kWh entered by the Operator with a valid-from day, on the Assignment. The Operator works out any base-fee share or dynamic-tariff average; the system has no formula for either. |
| Quantity only | Core | No price. |
| Strompreispauschale | Germany | The Reference Value of the calendar year (section 13.3). |

- The method is tied to the boundary the Jurisdiction sets (Germany: the calendar year): its validity starts on a 1 January or on the Assignment's start.
- A change of method within a year is warned about, and blocked once a Charging Receipt for that year is issued. Withdrawing every Charging Receipt of the year lifts the block.
- Changing the household price within the method is always allowed.
- The UI explains that receipt-only is meant for the household case and that a user who pays the Operator should be invoiced. Nothing enforces it.

### 2.7 Station

One charging device as CitrineOS records it: name (CitrineOS's connection name), protocol and one Metering Statement. The statement is the Operator's declaration: signed records, conformity-assessed meter, or not stated. It is a single current value per Station (not per EVSE, not dated); a newly synced Station starts as "not stated"; changing it names the User. Its only effects are a pre-check warning (section 7.1) and the wording of the disclosure text (section 13.4).

### 2.8 Transaction (the copy)

Everything a document needs is copied at import; no screen, Draft or document reads CitrineOS live. The copy holds:

- CitrineOS ids, the Authorization (or none), the raw token where CitrineOS recorded one.
- Start and end time.
- Start and end meter reading in Wh, whole numbers as the Station reports them.
- CitrineOS's `totalKwh`, used only as a cross-check.
- Stop reason.
- Station name, the EVSE with its public EVSE ID or number, Location name and address.

Periodic meter values are not copied.

**Billed quantity** = end reading minus start reading, in kWh with 3 decimals. A quantity is never entered or edited by hand, for any document type.

### 2.9 What a Transaction can be

These conditions are evaluated on the copy. A Transaction reaches a document only when none of the first five applies.

| Condition | Meaning | Operator's options |
| --- | --- | --- |
| Zero quantity | 0 kWh. Produces no line and no fee and needs no action. | None |
| Dismissed Transaction | Explicitly excluded with a reason, whether or not its Authorization is assigned. | Restore |
| Held Transaction | A reading is missing, the end reading is below the start reading, or the reading difference and `totalKwh` differ by more than 0.01 kWh. Leaves the state by itself when a later poll brings consistent data. | Release (only with both readings; accepts the reading difference), dismiss |
| Unassigned Transaction | No Assignment and no Exemption covers its start day, or it has no Authorization. | Assign or exempt the Authorization; dismiss. Without an Authorization: dismiss only (UA-1) |
| Exempt | An Exemption covers its start day. | None needed |
| Not priceable | Invoiced: no Price Version for its start day. Receipt-only: no Cost Basis value. Nothing is priced at 0 by omission. | Add the Price Version or value |
| Uninvoiced Transaction / Unreceipted Transaction | Priceable, and on no Draft and no issued, uncancelled Invoice (or unwithdrawn Charging Receipt). | Create a Draft |
| On a Draft | A line, or a blocked line when the Transaction became held or lost its price while on the Draft (section 5.1). | Remove from the Draft |
| On an issued document | Frozen. No other condition applies while the document is valid, and "dismiss" is not offered. A later contradiction is a Discrepancy (section 5.9). | Cancel or withdraw the document |

Dismissing, restoring and releasing each name the User.

A Transaction attributed to an Archived Customer and on no valid issued document is shown as "Transaction of an Archived Customer" (section 12.1).

### 2.10 Invariants the data model enforces

- A Transaction is on at most one Invoice that is a Draft or issued and not cancelled.
- A Transaction is on at most one Charging Receipt that is a Draft or issued and not withdrawn.
- A Transaction is on an Invoice or on a Charging Receipt, never both.
- A document number is unique and never reused.
- An issued document, its lines and its stored PDF are never changed.
- Deliveries, User records and the acts that name a User are never changed.

## 3. Sync

Tickets: [CitrineOS data access surface](https://github.com/cgiesche/citrineos-billing/issues/2), [Provision read access to the running CitrineOS instance](https://github.com/cgiesche/citrineos-billing/issues/6), [Transaction ingestion from CitrineOS](https://github.com/cgiesche/citrineos-billing/issues/11), [Unverified ingestion cases](https://github.com/cgiesche/citrineos-billing/issues/19). ADR 0007.

### 3.1 Read path

- The extension reads CitrineOS through its Hasura GraphQL API only, never through a database connection, and never writes.
- All CitrineOS access sits in one adapter.
- The service authenticates with its own OIDC service client (client-credentials grant), never with a User's token. In CitrineOS 2.x that client needs a role Hasura accepts and the tenant claim; Hasura then returns that tenant's rows only.
- The Hasura role CitrineOS ships (`user`) can write. This is an accepted, documented risk: read-only is enforced inside the adapter, which contains queries only, and a test fails the build if a mutation appears.

### 3.2 When

- A background poll, hourly by default, plus a "Sync now" button. The poll is an in-process timer guarded by a Postgres advisory lock, so two syncs never overlap.
- "Create Drafts for a period" syncs first. If that fails the Operator is warned that Transactions may be missing and may continue.
- The poll and "Sync now" carry no User; the UI shows "System".

### 3.3 What

- Transactions are imported only once CitrineOS marks them finished (`isActive: false`). A running Transaction is invisible; one stuck as active has to be fixed in CitrineOS.
- Transactions that started before the retention horizon (section 12.3) are ignored, so purged Transactions are not copied back.
- The list of Authorizations: token, type, status and the CitrineOS name. CitrineOS has no name column; by convention the name is an entry of type `name` in the `additionalInfo` list. The sync takes the first such entry that is not blank, trimmed; anything else counts as no CitrineOS name.
- Stations: name, protocol. Their EVSEs: public EVSE ID and number, for the Transactions (ADR 0014).
- The raw token of a Transaction without an Authorization: from the Station's `TransactionEvent` messages in CitrineOS's log of OCPP messages, the only place CitrineOS records it (UA-1). The log is not relied on: a token it no longer holds is not copied, and one already copied stays.
- Station name, EVSE and Location data on a Transaction follow CitrineOS until Issue freezes them on the document. A later change reaches future documents only and raises nothing on issued ones (ADR 0013). When CitrineOS no longer holds the Station, the EVSE or the Location of a Transaction, the copy keeps what it last knew of it.
- Meter readings by protocol:
  - Which of the two applies follows from the records of the Transaction, not from the protocol its Station speaks now.
  - OCPP 1.6: from the Station's start and stop records. Verified on the live instance.
  - OCPP 2.0.1: the first and last energy register value of the Transaction, from its meter values (UA-2, confirmed with a simulated Station). A Transaction whose readings cannot be determined is a Held Transaction.
- Facts about the source data the adapter must respect: CitrineOS mixes units (`Transactions.meterStart` in kWh, start and stop records and meter values in Wh); `timeSpentCharging` is the duration, not charging time, and is not used; `Evses.evseId` is meant for the public EVSE ID but may hold any text, so only a value of the public form is taken.

### 3.4 Changes after import

Every poll compares each Transaction still present in CitrineOS with its copy, across every copied field.

- Not on an issued document: the copy is updated and any Draft re-prices. A Transaction on a Draft that becomes a Held Transaction stays there as a blocked line; one that drops to zero quantity leaves the Draft (section 5.1).
- On an issued document: the document stays untouched. The change raises a Discrepancy with old and new values (section 5.9), and the Operator decides whether to cancel and reissue, withdraw and replace, or acknowledge (UA-3). A change to the Station (id, name), its EVSE or its Location raises nothing: it counts for future documents only (ADR 0013).
- Gone from CitrineOS (retention drop, deletion): the copy stays, with no warning.

### 3.5 Failure and schema drift

- A failed poll changes nothing and is retried at the next interval.
- The UI always shows the time of the last successful sync and warns when it is older than 24 hours.
- At startup and before each poll the adapter checks through introspection that every table and field it reads exists. If not, syncing stops with a clear message and the rest of the application keeps working on the copy.
- Nothing is refused by version number alone. The tested CitrineOS versions are named in section 15.5.

### 3.6 Days and times

One time zone configured per instance (for example `Europe/Berlin`) decides every day boundary and every time printed on a document. The time zone of the CitrineOS Location is ignored.

The time zone is fixed like the Jurisdiction: once the first document (Invoice or Charging Receipt) is issued, the service refuses to start with a different value. Before that a change re-derives every day from the stored timestamps; Assignment days and Price Versions are calendar dates and do not move. An Operator who moves time zones starts a new instance.

## 4. Pricing and valuation

Tickets: [Pricing model](https://github.com/cgiesche/citrineos-billing/issues/8), [Charging Receipt content and flow](https://github.com/cgiesche/citrineos-billing/issues/10). ADRs 0002, 0003.

### 4.1 Which day decides what

| Decided by | What |
| --- | --- |
| Start day of the Transaction | The Assignment or Exemption, the Billing Period or Receipt Period, the Price Version, the household supplier price, the year of the Strompreispauschale |
| End day of the Transaction | The Tax Regime and the VAT rate (the supply date) |
| Day of Issue | The document date, the year in the number, the start of the Retention Period |

A Transaction is never split across a price change.

### 4.2 Invoice lines

- Line amount = kWh (3 decimals) × unit price + flat fee, rounded commercially to the cent per Transaction.
- A price of 0 is allowed and gives a normal line.
- Lines are summed. VAT is derived once per document and VAT rate: extracted from the sum for a gross Tariff, added to the sum for a net Tariff. Two rates on one document give one VAT block per rate.
- Under a Tax Regime with VAT an Invoice lies within one Price Kind: lines from gross Tariffs and lines from net Tariffs never share an Invoice (section 7.1), so each Invoice has one derivation per rate.
- Under a Tax Regime without VAT (Kleinunternehmer) the Price Kind has no effect: the entered price is the price and no VAT appears anywhere.
- An entered price is never recalculated when a VAT rate or the Tax Regime changes. The UI warns so the Operator can add a Price Version.
- Pricing does not know how a Station measures.

### 4.3 Charging Receipt lines

- Amount = kWh × price per kWh, rounded commercially to the cent per line, then summed. Gross amounts only. No flat fee. The Tax Regime plays no role.
- Quantity only: no price, no amounts, no money total.

### 4.4 When a price is fixed

Prices are calculated when a Draft is built and whenever it is shown, and frozen at Issue with unit price, quantity and amount stored on the line. Before Issue everything re-prices; after Issue nothing does.

## 5. Documents

Tickets: [German legal requirements for Invoices for charging](https://github.com/cgiesche/citrineos-billing/issues/3), [Requirements for Charging Receipts for employer reimbursement](https://github.com/cgiesche/citrineos-billing/issues/4), [Invoice lifecycle and numbering](https://github.com/cgiesche/citrineos-billing/issues/9), [Charging Receipt content and flow](https://github.com/cgiesche/citrineos-billing/issues/10), [Station requirements for kWh billing](https://github.com/cgiesche/citrineos-billing/issues/21). ADRs 0004, 0005, 0006, 0011.

### 5.1 Draft

- A stored object without number or legal standing. It follows Tariff, Cost Basis, Assignment, Customer and Override changes until Issue.
- Its set of Transactions is fixed at creation. The Operator can remove Transactions (they become Uninvoiced or Unreceipted again), refresh it to pull in such Transactions of its period, or delete it. A hint shows when newer ones exist. A removed Transaction returns on refresh unless it is dismissed.
- **The Operator's own acts take a line away silently.** A Draft loses a Transaction at once and without a warning when an Assignment change takes it away, an Exemption covers its start day, or the Operator dismisses it. The line returns on refresh only once the act is undone.
- **What happens to a Transaction blocks the Draft.** A Transaction on a Draft that becomes a Held Transaction after a sync, or loses its price (no Price Version for its start day, no household price, no Cost Basis value), stays on the Draft as a blocked line: no amount, the reason shown. A Draft with a blocked line cannot be issued, singly or by "Issue all", until the cause is fixed or the Operator removes the line by hand. A held line unblocks by itself when a later poll brings consistent data or the Operator releases the Transaction. Blocked lines only arise on an existing Draft: building Drafts never picks up a Transaction that is held or has no price.
- A Transaction whose quantity drops to zero after a sync leaves the Draft: zero quantity produces no line.
- **A Draft never exists without lines.** A Draft that loses its last line, by any of the above, by a Tariff change that moves its lines to the other Price Kind's Draft, or by removal by hand, is deleted immediately. A Draft holding only blocked lines is not empty and stays.
- No hand-edited prices or values and no free-text lines. A wrong price is fixed in the Tariff or the Cost Basis.
- The preview is the real rendering with a "Draft" watermark and no number, produced on demand and never stored.
- Drafts have no retention and name no User.

### 5.2 Issue

One explicit, irreversible act of a User. It:

- assigns the number and sets the document date to today;
- freezes lines, Customer data, Operator master data, language, Jurisdiction, the Metering Statement of each Station and, for an Invoice, the Tax Regime;
- records internally which values came from an Override (nothing about it is printed);
- renders the PDF and stores it with a content hash. The stored PDF is the original and is never rendered again.

Issue is blocked, with the reason shown in the Draft review, when:

- the Draft has no Transactions (a total of 0, or no money total at all, can be issued);
- mandatory data is missing (5.4, 5.6);
- a Reference Value the Draft needs has neither a shipped value nor an Override for the period.

Issue and send are separate steps.

### 5.3 Numbering

- Two ranges: one for Invoices and Cancellation Invoices together, one for Charging Receipts.
- Numbers are assigned only at Issue, which makes each range gapless in practice. Gaplessness is not a legal requirement; gaps left by a Purge stay explainable through the stub.
- The format is configurable per range (prefix, year, counter, for example `RE-2026-0001` and `LB-2026-0001`) with a settable start value. The year comes from the document date; the counter resets per year only if the format contains the year.
- The format can change for future numbers only. The system refuses a format or start value that could repeat an existing number. The Jurisdiction can add its own check on the format.

### 5.4 Invoice

Covers one Customer and one Billing Period of whole days, within one Tax Regime and, where that regime has VAT, within one Price Kind. The default period is the previous calendar month; a single Transaction or an ad hoc span is a narrower period. Periods may overlap or leave gaps; invariant 2.10 prevents double invoicing.

**Tax Regime switch.** Which Transactions a run picks up is decided by start day within the requested span, as always; the end day decides the regime of each. Where they fall under two regimes there is one Draft per regime, and each prints and stores the requested period cut to the days its regime was in force:

- the old regime's Draft runs from the requested start to the day before the switch;
- the new regime's Draft runs from the switch day to the requested end, or is the switch day alone when the requested period ends before it.

Example, switch on 15 March, run for 1 to 31 March: "1 to 14 March" and "15 to 31 March". A Transaction that starts on 14 March and ends on 15 March is on the second Draft, its line showing the true start time one day before the printed period. Example, switch on 1 January, run for December: a Transaction from 31 December to 1 January gets its own Draft under the new regime with the period "1 January". It is not left to the January run.

**Lifecycle**: Draft → issued → cancelled. Sent and paid are records, not states.

**Mandatory for Issue**: Operator name, address and the tax identifier the Jurisdiction requires; Customer name and address; a payment term. A business Customer's VAT ID is optional. Bank details are not mandatory: the Operator may be paid in cash or otherwise (the pre-check warns, section 7.1).

**Content**

- Title, number, Invoice date, Billing Period (which serves as time of supply).
- Operator and Customer as frozen, with the identifiers and notices the Jurisdiction requires for the Tax Regime (section 13.2).
- The Customer Number, in the header block beside number and date, frozen at Issue like name and address. A Cancellation Invoice prints it too.
- The Customer Reference, where the Customer has one, in the header block as "Your reference" / "Ihr Zeichen", frozen at Issue. A Cancellation Invoice prints it too.
- One line per Transaction: position, start time with the end time below it, Station name with the EVSE below it (ADR 0014), the Authorization's label, start meter reading with the end reading below it, quantity in kWh to 3 decimals, unit price, flat fee where there is one, amount. A Tariff with only a flat fee prints readings and quantity all the same; there is no quantity-free layout. Transactions with 0 kWh produce no line.
- Once per Station: its name, the name and address of its Location, and the disclosure text for its Metering Statement. The Location is never repeated on the lines.
- Under a Tax Regime with VAT, the column headers of unit price, flat fee and amount state the Price Kind ("incl. VAT" or "excl. VAT").
- Totals: under a Tax Regime with VAT, net, VAT and gross per rate, in the order of derivation so that the lines add up to the first figure: on a gross Invoice the total (gross), then the VAT it includes and the net amount; on a net Invoice the net sum, plus VAT, then the total (gross). Without VAT, one total and the regime's notice, and no rate or tax amount anywhere.
- The payment block:
  - a fixed catalogue sentence with the due date ("Payable by 24 December 2026 without deduction"), or "Payable immediately" for a term of 0 days;
  - the bank details from Operator master data, where an IBAN is stored;
  - "Payment reference: <Invoice number>";
  - an EPC QR code ("GiroCode") holding account holder, IBAN, BIC where stored, the total and the Invoice number, printed only when an IBAN is stored, the currency is EUR and the total is positive.
- A Cancellation Invoice prints no payment block.
- Sender block, logo and footer text from Operator master data (section 6).

**Model**: the stored Invoice carries EN 16931 semantics (seller and buyer identifiers, unit codes, VAT breakdown per rate and category, payment terms), so that an e-invoice output can be added later without remodelling issued documents.

**Payment status**: open or paid, with a paid date and an optional note, set by hand and reversible. No partial payments and no amounts. "Overdue" is a derived hint from the due date. Setting it names no User.

### 5.5 Cancellation Invoice

- The only correction of an issued Invoice, also for a wrong address. A changed Invoice is always a new Invoice. The word "Gutschrift" is never used.
- It has no Draft: a User confirms with a mandatory reason and it is issued at once, with the next number of the Invoice range.
- It names the original's number and date, repeats its lines with negated amounts, inherits its language, and releases its Transactions, which become Uninvoiced again.
- It repeats everything frozen on the original: Operator master data, Customer name and address, Customer Number, Customer Reference, Billing Period, Tax Regime, VAT rates, Price Kind and the Station texts. Only its number, its date and the cancellation sentence are its own. Data corrected since appears on the new Invoice, so no mandatory-data check applies. The email goes to the Customer's current address, which is a Delivery and not document content.
- It cannot itself be cancelled. It is sent like an Invoice.
- A paid Invoice can be cancelled, with a warning; refunds happen outside the system.
- An Assignment change that contradicts an issued Invoice only raises a Discrepancy on it (section 5.9).

### 5.6 Charging Receipt

Covers exactly one receipt-only Assignment and one Receipt Period: one vehicle, one employer text, one Cost Basis method per document. The default period is the previous calendar month. A Receipt Period never crosses the Jurisdiction's boundary (Germany: the calendar year); a span over it yields two Drafts. An Authorization replaced within a month gives the same vehicle two Charging Receipts.

No Charging Receipt is derived from or refers to an Invoice. A Customer who pays the Operator and is reimbursed uses the Invoice as proof.

**Lifecycle**: Draft → issued → withdrawn. No payment status.

**Mandatory for Issue**: Operator name and address, Customer name, vehicle reference. Customer address and employer are optional; an employer address needs an employer name.

**Addressing** (ADR 0012): where the Assignment names an employer, the Charging Receipt goes from the Customer (sender block) to the employer (address field), and a header line "Aussteller" / "Issuer" names the Operator with its address and the Customer Number. Without an employer it goes from the Operator to the Customer. The addressing is derived, never stored. The Operator is the issuer and the Customer receives the Delivery either way.

**Content**

- Title "Ladebeleg" / "Charging Receipt", number, date, Receipt Period.
- Operator as issuer with name and address and **no** tax number. Customer name and address. The Customer Number, in the header block beside number and date, frozen at Issue; a replacement after a Withdrawal prints it too. Vehicle reference and employer from the Assignment.
- The not-an-invoice statement (section 13.4).
- One line per Transaction: position, start time with the end time below it, Station name with the EVSE below it (ADR 0014), the Authorization's label, start meter reading with the end reading below it, kWh to 3 decimals, price per kWh, gross amount. No Location address. Transactions with 0 kWh produce no line.
- A subtotal per calendar month when the period covers several months.
- Once per Station: name and disclosure text, as on an Invoice.
- The Cost Basis block (section 13.4). With quantity only there is no price column, no amounts and no money total.
- No VAT rate or amount anywhere.
- Footer text from Operator master data, as on an Invoice. Logo and contact details of the Operator too, but only where the Operator is the sender. No bank details, no payment block and no Customer Reference.
- On a replacement: "replaces Charging Receipt no. X of date Y".

**Withdrawal**: the only correction. A User withdraws an issued Charging Receipt with a mandatory reason, which releases its Transactions. There is no cancellation document and there are no negative lines. The withdrawn receipt stays stored, readable and downloadable, marked as withdrawn. A Withdrawal sends no email. A later change to the Assignment or to the household price only raises a Discrepancy on an issued receipt (section 5.9).

### 5.7 Language

German or English, a Customer setting, frozen at Issue. One language per document; there is no bilingual layout.

### 5.8 Rendering

- Layouts are code shipped with the service, rendered in-process by pdfmake. The Operator configures logo, company master data and footer texts, nothing else.
- Real font files are shipped and embedded, which keeps a later PDF/A-3 output possible.
- Issued PDFs live in the database next to their content hash.

### 5.9 Discrepancy

Ticket: [Drafts and issued documents when a Transaction stops being eligible](https://github.com/cgiesche/citrineos-billing/issues/28).

A Discrepancy is a recorded difference between a line of an issued document and the current data, with the old value, the new value and its cause. It replaces the earlier "changed after Issue" mark and the "flag". It never changes the document, blocks nothing, and appears on no PDF, in no email and in no export.

**Raised by exactly three causes:**

1. A sync changes a copied field of a Transaction on an issued document (section 3.4), other than those that describe the Station or its Location.
2. An Assignment or Exemption change after which the Transaction would no longer belong to the document's Customer, Assignment or Billing Mode.
3. A household price change that covers the start day of a line on an issued Charging Receipt.

Not a cause: changes to a Station or its Location (ADR 0013), Tariff and Price Version changes, Customer master data, Labels, Overrides.

**Shown** as a badge on the document in the document list (with a filter), as a section on the document's detail page listing each Discrepancy with old and new value, and as the count tile "Documents to check" on the Overview.

**Ends in exactly three ways:**

1. The document is cancelled or withdrawn: its Discrepancies are closed with it.
2. The data returns to what the document says: the Discrepancy disappears by itself.
3. A User acknowledges it ("checked, the document stands") with an optional note. This records the User and the time; the Discrepancy stays on the detail page as acknowledged and no longer counts on the badge or the tile. A later, different change raises a new one.

## 6. Operator settings

Business settings live in the database and are edited in the UI:

- Company master data, frozen on every document at Issue:
  - company name (mandatory) and an optional second name line (for example the owner of a sole proprietorship);
  - street, postcode, city, country (mandatory);
  - tax identifiers as the Jurisdiction declares them;
  - email, phone and website, all optional, printed in the sender block when filled;
  - logo, optional;
  - bank details: account holder (defaults to the company name), IBAN (checksum validated), optional BIC and bank name. Printed on Invoices only;
  - payment term: one whole number of days for the instance, default 14, no term per Customer. The due date is the Invoice date plus those days. No free payment text and no early-payment discount;
  - one footer text per language, printed on Invoices, Cancellation Invoices and Charging Receipts alike. It is where the legal details of a registered company go (legal form, seat, register court and number, managing directors); the settings page says so, and the content is the Operator's responsibility. There are no structured fields for them.
- Tax Regime as a dated setting (which regimes exist is the Jurisdiction's).
- The two number formats and start values.
- Tariffs and the default Tariff.
- Overrides of Reference Values (section 13.5).
- Email: Reply-To, BCC, one signature per language (section 8).
- The retention horizon for data on no document (section 12.3).

Instance settings come from the environment (section 15.4).

## 7. Invoicing run

Tickets: [Invoice lifecycle and numbering](https://github.com/cgiesche/citrineos-billing/issues/9), [Charging Receipt content and flow](https://github.com/cgiesche/citrineos-billing/issues/10), [Email delivery of documents](https://github.com/cgiesche/citrineos-billing/issues/15).

Only a User starts it; there is no scheduler.

### 7.1 Create Drafts for a period

1. Sync (section 3.2).
2. Pre-check for the period, as a list with links to where each item is fixed. The Operator may proceed anyway:
   - Unassigned Transactions;
   - Held Transactions;
   - Transactions without a Price Version;
   - Transactions without a Cost Basis value;
   - Transactions of an Archived Customer (section 12.1);
   - Authorizations whose Label is the bare token value;
   - Invoice Drafts with a positive total while no IBAN is stored;
   - Invoice Drafts that would hold kWh lines from a Station whose Metering Statement is not "signed records";
   - Charging Receipt Drafts that would hold lines from a Station whose Metering Statement is "not stated";
   - Customers who get two Invoice Drafts because of a Tax Regime switch, with the switch day.
3. One Invoice Draft per Customer with Uninvoiced Transactions in the period (two where its Transactions fall under two Tax Regimes, each with the period cut at the switch day, section 5.4), and one Charging Receipt Draft per receipt-only Assignment with Unreceipted Transactions (two where the period crosses the Jurisdiction's boundary).
4. Under a Tax Regime with VAT, a Customer whose Transactions resolve to gross and to net Tariffs gets one Invoice Draft per Price Kind (so up to three Drafts where the period also spans a switch to or from a regime without VAT). The two Drafts are independent documents: two rows in the Draft list, each tagged "gross prices" or "net prices", each reviewed, issued, numbered, emailed, marked paid and cancelled on its own, with no link between them. There is no pre-check item for this. Under a regime without VAT there is no split.
5. Until Issue a Transaction sits in the Draft of the Price Kind its Tariff resolves to now: changing an Assignment's Tariff or the default Tariff moves its lines between the Customer's Drafts, and a missing Draft is created when the Drafts are next built. An issued Invoice is never touched. A Draft that loses its last line this way is deleted (section 5.1).

Variants: one Customer with a free Billing Period; one receipt-only Assignment with a free Receipt Period.

### 7.2 Review and Issue

One review list holds both document types. Each Draft is reviewed with its preview and issued singly, or all together with "Issue all", which covers every Draft without missing data. A Draft with missing data, including a blocked line (section 5.1), shows what is missing.

### 7.3 Send

"Send all" covers the documents just issued that are not yet sent, behind a confirmation list showing the recipient per document. Documents of Customers without an email address are listed as download-only and skipped. Emails go out one after another in the process; a failure on one does not stop the rest.

## 8. Delivery

Ticket: [Email delivery of documents](https://github.com/cgiesche/citrineos-billing/issues/15).

- A Delivery is one recorded attempt, by email or by download. A document can have many; none is ever changed or removed.
- An emailed Delivery holds time, User, the recipients actually used, the outcome (accepted by the mail server, or failed), the server's response and the message ID.
- A download Delivery holds time and User. Only the explicit "Download" action records one; viewing the PDF in the application records nothing.
- A document counts as not yet sent while it has neither an accepted emailed Delivery nor a download Delivery.
- Documents go to the Customer, never directly to an employer.

**Recipients**: the send dialog pre-fills the Customer's address; the User may change it or add addresses for that one send. An optional BCC address of the Operator receives every outgoing email.

**Sender**: the From address is instance configuration; its display name is the Operator's company name. Reply-To is an optional setting and defaults to the From address.

**Email**

- One email per document, plain text, PDF attached and never linked. No HTML, logo or tracking.
- Fixed texts from the message catalogue, one per document type (Invoice, Cancellation Invoice, Charging Receipt) and language. No template editor and no free text per send.
- Language: the one frozen on the document, not the Customer's current setting.
- Subject: document type and number. The Customer Number appears in neither subject nor body. Body: number and period; for an Invoice also the total and the due date; for a Cancellation Invoice the Invoice it cancels.
- Signature: one per language written by the Operator; when empty, a generated one (company name, address, Reply-To address). A missing signature never blocks sending.
- Attachment and download name: `Rechnung-<number>.pdf`, `Stornorechnung-<number>.pdf`, `Ladebeleg-<number>.pdf`, or `Invoice-`, `Cancellation-Invoice-`, `Charging-Receipt-`, by the document's language.

**Failures**: the system knows only what the mail server says at send time. The UI says "handed to the mail server", never "delivered". One attempt with a timeout, no automatic retry; a failure is a Delivery with the server's error, and the User presses "Send" again. No bounce processing.

**Limits**: a cancelled Invoice and a withdrawn Charging Receipt can no longer be emailed but stay downloadable. Documents of an Archived Customer cannot be emailed. Resending is otherwise allowed at any time.

**Without SMTP** the instance is download-only and the send actions are hidden. With it, the settings page offers "Send test email" to the logged-in User.

## 9. Bookkeeping Export

Ticket: [Exports for bookkeeping](https://github.com/cgiesche/citrineos-billing/issues/18).

One export serves the tax advisor and a tax audit: a ZIP for a span picked by date of Issue (any from-day and to-day, presets for previous month, quarter and year). It is core and identical in every Jurisdiction. It is started from the documents area.

- Each document appears once, in the span of its own Issue. An Invoice and its Cancellation Invoice name each other by number; the original's row shows "cancelled" only in exports made after the cancellation.
- **Invoice tables** (Invoices and Cancellation Invoices, so they hold revenue only):
  - Documents: number, date of Issue, Billing Period, Customer name and address as issued, Tax Regime, net, VAT and gross totals, the number of the document it cancels or is cancelled by, payment status with paid date and note as of export time.
  - Tax totals: one row per document and VAT rate; a document without VAT has one row with no VAT.
  - Lines: one row per line with the Transaction's identifier, start, end, location, Authorization, meter readings, quantity, price and amount.
- **Charging Receipt tables**: receipts and receipt lines, withdrawn ones included and marked.
- The stored original PDF of every document in the span, named by number and referenced from its row.
- The Customer Number on every document row, next to the name and address frozen on the document. No internal database id is exported.
- A purged document appears as a row with number, kind, date of Issue and Customer Number only.
- One description file, in German and English, explaining every table and column, and stating when the export was created.
- Format: CSV, UTF-8, comma-separated, English column names, ISO dates, decimal point, whatever the UI language.
- Only data frozen on issued documents is exported. Tariffs, Price Versions, Overrides, Assignments, Deliveries, Users and Transactions on no document are not; they stay reachable through the database dump.
- An export leaves no record, names no User, is not stored and is not a Delivery.

## 10. Per-Customer data export

"Export Customer data" yields a ZIP with a JSON file (master data including the Customer Number, Assignments, Transactions, Deliveries) and all issued PDFs of that Customer. It works for an Archived Customer and is separate from the Bookkeeping Export.

## 11. Users and login

Ticket: [Operator users and permissions](https://github.com/cgiesche/citrineos-billing/issues/16).

- Login is the server-side Authorization Code flow with PKCE through `openid-client`, configured by issuer URL, client id and secret (discovery). Nothing provider-specific. The browser holds only an opaque, HTTP-only, secure session cookie; sessions live in Postgres.
- Only accounts whose ID token carries a configured claim value may log in. Claim name and value are instance configuration; there is no open mode and the service refuses to start without them. Other accounts get a "no access" page.
- There is one permission level: every User can do everything. A read-only level can be added later without changing stored data.
- A User record is created at first login, keyed by issuer and subject, with display name and email as last seen. The UI has a read-only list and no User management.
- A session ends after 12 hours at most with no silent renewal; the claim is checked at login only.
- Logout ends the local session, and the provider's session too when the provider advertises a logout endpoint.
- User names appear only in the UI, never on a document or in an email.

**Acts that record the User and the time**: Issue, Cancellation Invoice, Withdrawal, each Delivery, creating or removing an Override, dismissing or restoring a Transaction, releasing a Held Transaction, acknowledging a Discrepancy, changing a Metering Statement, Purge.

Nothing else records a User (Customer master data, Assignments, Exemptions, Tariffs, Price Versions, Drafts, payment status, exports). There is no general change log.

User records and the acts that name them are never changed and show the name as last seen. A new provider or realm makes new User records; there is no merge tool. A record lives as long as a retained act names it; a User who never performed a recorded act can be deleted by any User.

## 12. Archiving, retention and Purge

Ticket: [Data protection and retention](https://github.com/cgiesche/citrineos-billing/issues/17). ADR 0010.

### 12.1 Deleting and archiving a Customer

- Without issued documents the Customer is deleted: the Customer, its Assignments and its Drafts go, and its Transactions become Unassigned Transactions again. Its Customer Number is not handed out again.
- With issued documents the Customer can only be archived. An Archived Customer is hidden from lists and pickers, all its Assignments end, no new Draft and no email Delivery is possible, and its issued documents stay readable and downloadable. This is the restriction of processing; erasure is refused until retention ends.
- Archiving is refused while the Customer has a Draft, or any Transaction that is not on a valid issued document, not dismissed and not zero quantity: Uninvoiced and Unreceipted Transactions, Held Transactions and Transactions without a price alike. The refusal lists them, so the Operator bills or dismisses each first.
- A Transaction can still reach an Archived Customer afterwards: one from before the archiving day that syncs late, or one released by cancelling or withdrawing a document, which stays possible. It is shown on the Overview and in the pre-check as "Transaction of an Archived Customer" with two options: restore the Customer, or dismiss the Transaction. Nothing is created for an Archived Customer automatically.
- Any User can restore an Archived Customer. Ended Assignments stay ended.
- Master data is never anonymised.

### 12.2 Retention Periods

A Reference Value per kind of document (Germany: section 13.3), counted from the end of the calendar year of Issue. It covers the data the document was made from: its Transactions, Assignment, Price Version or Cost Basis, and Deliveries. An Invoice and its Cancellation Invoice expire each by their own year of Issue.

### 12.3 Data on no issued document

- Unassigned, Dismissed, Held and exempt Transactions become purgeable after the retention horizon: by default 3 years after the end of the year they started in. The horizon is one configurable number.
- Assignments and Exemptions become purgeable once no remaining Transaction or document refers to them.
- The sync ignores Transactions older than the horizon.

### 12.4 Purge

- The system deletes nothing on its own. It lists what has passed its Retention Period or horizon; a User selects all or some and confirms once, by typing a word the dialog names.
- A Purge removes the document, its PDF, its Deliveries and its copied Transactions. A Transaction held by several documents goes with the last of them.
- A stub stays for good: number, kind of document, date of Issue, the Customer Number, and the Purge with its User and time. It holds nothing else about the Customer.
- An Archived Customer is deleted with the Purge of its last document. A User record is deleted with the Purge of the last act that names it; the Purge itself is such an act.

### 12.5 Backups and storage

Documentation only. Backup is the Operator's job: one `pg_dump` of the billing database is complete, because issued PDFs live in it. Purged data survives in backups until they rotate out; the documentation tells the Operator to keep rotation short and not to restore purged data. The application does no encryption at rest.

## 13. Jurisdiction

Ticket: [Country-extensibility seam](https://github.com/cgiesche/citrineos-billing/issues/14). ADR 0009.

### 13.1 The seam

- One code module per Jurisdiction, shipped with the service, behind one interface. The core talks only to the interface.
- One Jurisdiction per instance, set by configuration; `DE` is the only accepted value in v1. Once the first document is issued the service refuses to start with a different value. Every issued document records its Jurisdiction.
- A fictional Jurisdiction (different rates, another correction-document name) exists in the test suite only, to prove that the core holds no German rule.

| The Jurisdiction supplies | The core owns |
| --- | --- |
| The list of Tax Regimes; mandatory Invoice fields and notices per regime | Tax Regime as a dated Operator setting that shows VAT or not |
| Dated VAT rates (Reference Values) | Rounding per line, VAT once per document and rate |
| Which tax identifiers Operator and Customer have | Storage of a generic list of labelled identifiers |
| Name and required texts of the correction document; a check on the number format | Cancel in full and reissue; Withdrawal; the two number ranges |
| Statutory Cost Basis options with yearly values and wording | Charging Receipt, receipt-only Billing Mode, Draft, Issue, the neutral not-an-invoice statement, no-VAT presentation; the Cost Basis methods household supplier price and quantity only |
| Legal references on a Charging Receipt | |
| The boundary a Receipt Period must not cross | |
| Retention Periods per kind of document (Reference Values) | Archiving, Purge, the retention horizon |
| The measured-value disclosure text | Metering Statement, pre-check warning |
| The currency | |
| Legally fixed texts, complete in every offered language (enforced by types) | The general message catalogues |

There is no e-invoice hook. Cross-border tax cases would be rules inside a Jurisdiction and are not specified. Accepted limit: a country that demands partial credit notes or gapless numbering needs core work.

### 13.2 Germany: Tax Regimes and Invoice content

| | Regular VAT | Kleinunternehmer (§ 19 UStG) |
| --- | --- | --- |
| Mandatory content | The items of § 14 Abs. 4 UStG: both names and addresses, Steuernummer or USt-IdNr. of the Operator, Invoice date, number, quantity and type of supply, time of supply, net amount by rate, rate and tax amount | The reduced list of § 34a UStDV: both names and addresses, Steuernummer or USt-IdNr., date, quantity and type, the total in one sum |
| VAT | Shown per rate | No rate and no tax amount anywhere (tax shown by mistake is owed, § 14c UStG) |
| Notice | None | The § 19 notice (13.4) |

- Operator identifiers: Steuernummer and USt-IdNr.; at least one is mandatory for issuing an Invoice. Customer identifier: USt-IdNr., optional, businesses only.
- The small-amount simplification (§ 33 UStDV) is not used.
- The correction document is called "Stornorechnung" / "Cancellation Invoice".
- Number format: no constraint beyond the core's uniqueness.
- Receipt Period boundary: the calendar year.
- Currency: EUR.
- An English Invoice is permissible; the tax office may demand a translation.

### 13.3 Germany: Reference Values

| Value | Shipped | Source |
| --- | --- | --- |
| VAT rate | 19 % | § 12 Abs. 1 UStG; charging is a supply of goods |
| Strompreispauschale 2026 | 0.34 EUR/kWh | BMF letter of 11 November 2025 |
| Strompreispauschale 2027 and later | Not shipped until verified from a primary source (UL-1) | |
| Retention Period, Invoice and Cancellation Invoice | 8 years | § 14b UStG |
| Retention Period, Charging Receipt (withdrawn ones included) | 6 years | § 147 AO, as a business letter (UL-2) |

A year without a Strompreispauschale value blocks Issue with this Cost Basis; there is no fallback to another year.

### 13.4 Germany: legal texts

These are legal texts of the module. The Operator cannot edit them. The wording below is the assembly's draft for the Operator and the tax advisor to confirm, except the German disclosure texts, which were decided word for word. No text claims conformity with calibration law.

**§ 19 notice** (Invoice and Cancellation Invoice under Kleinunternehmer)

- DE: "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet."
- EN: "No VAT is charged, in accordance with § 19 UStG (German small-business exemption)."

**Cancellation Invoice**

- DE: "Stornorechnung zur Rechnung Nr. {number} vom {date}. Sie hebt die genannte Rechnung vollständig auf."
- EN: "Cancellation Invoice for Invoice no. {number} of {date}. It cancels that Invoice in full."

**Not-an-invoice statement** (Charging Receipt; the core's neutral statement plus the German reference)

- DE: "Dieser Ladebeleg ist keine Rechnung im Sinne des § 14 UStG. Er weist keine Umsatzsteuer aus und begründet keine Zahlungsforderung."
- EN: "This Charging Receipt is not an invoice within the meaning of § 14 UStG (German VAT Act). It shows no VAT and creates no payment claim."

**Replacement note** (Charging Receipt that replaces a withdrawn one)

- DE: "Ersetzt Ladebeleg Nr. {number} vom {date}."
- EN: "Replaces Charging Receipt no. {number} of {date}."

**Cost Basis block**

- Strompreispauschale
  - DE: "Kostenbasis: Strompreispauschale {year}, {value} EUR je kWh (BMF-Schreiben vom 11. November 2025, BStBl 2025 I S. 1929)."
  - EN: "Cost basis: statutory flat electricity price (Strompreispauschale) {year}, {value} EUR per kWh (letter of the German Federal Ministry of Finance of 11 November 2025)."
- Household supplier price, followed by every price that applies in the period with its valid-from day
  - DE: "Kostenbasis: Strompreis des Haushalts. Der Preis je kWh wurde dem Stromliefervertrag des Haushalts entnommen und vom Aussteller erfasst. Der Vertrag ist dem Arbeitgeber auf Verlangen vorzulegen."
  - EN: "Cost basis: the household's electricity price. The price per kWh was taken from the household's electricity supply contract and entered by the issuer. The contract is to be shown to the employer on request."
- Quantity only
  - DE: "Dieser Ladebeleg weist nur Energiemengen aus. Die Bewertung bleibt dem Arbeitgeber überlassen."
  - EN: "This Charging Receipt states energy quantities only. Valuation is left to the employer."

**Disclosure text**, printed once per Station on Invoices and Charging Receipts, by Metering Statement.

- Not stated
  - DE: "Die Energiemengen ergeben sich aus der Differenz zwischen End- und Anfangszählerstand des Zählers der Ladestation {name}. Die Zählerstände wurden von der Ladestation elektronisch übermittelt und ohne manuelle Eingabe übernommen."
  - EN: "The energy quantities are the difference between the end and start readings of the meter of Station {name}. The readings were transmitted electronically by the Station and taken over without manual entry."
- Conformity-assessed meter: the same with "des konformitätsbewerteten Zählers (MID)" / "of the conformity-assessed meter (MID)" in place of "des Zählers" / "of the meter", plus
  - DE: "Signierte Messdatensätze liegen nicht vor."
  - EN: "Signed measurement records are not available."
- Signed records: the "not stated" text plus
  - DE: "Signierte Messdatensätze der Ladestation stellt der Betreiber auf Anfrage bereit."
  - EN: "The operator provides the Station's signed measurement records on request."

### 13.5 Reference Values and Overrides

- Reference Values ship with the release.
- An Override is the Operator's dated value with a reason. It replaces a Reference Value or fills in a missing one. Only numbers can be overridden (VAT rates, yearly values, Retention Periods), never rules or legal texts.
- The settings screen shows the shipped value beside the Override. An Override keeps winning when a later release ships a value for the same period; the difference is shown.
- Drafts follow Overrides. Creating and removing one names the User.

## 14. Web UI

Tickets: [Web UI look and feel](https://github.com/cgiesche/citrineos-billing/issues/13), [Station requirements for kWh billing](https://github.com/cgiesche/citrineos-billing/issues/21). References, both never merged: variant D of the prototype on branch `prototype/professional-ui` for the look, the Customer page, the Assignment page, the Transactions list and Settings; variant A of the prototype on branch `prototype/web-ui-look-and-feel` for the arrangement of Overview, Invoicing run and Documents. The reasons are in [`findings/professional-ui-patterns.md`](findings/professional-ui-patterns.md).

- **One responsive layout** for desktop and phone, with the full feature set on both. Tables turn into stacked rows on narrow screens.
- **Navigation** is by object type. Desktop: a fixed left sidebar with sync status, "Sync now" and the language switch at its foot. Phone: a bottom tab bar under a slim top bar.
- **Look**: shadcn/ui components on a petrol palette with a dark sidebar. Petrol marks what can be acted on and where the User is; other colours only carry meaning (document type, state, warnings), always together with a text. No decoration.
- **Contrast**: text has at least 7:1 against its background, the borders of form controls at least 3:1. Disabled controls are exempt.
- **Language**: the UI follows the User (browser default, switchable). Dates, numbers and money are formatted through `Intl`.

### 14.1 Prototyped screens

- **Overview**: count tiles (Unassigned Transactions, Held Transactions, Drafts to review, open Invoices, Documents to check, and Transactions of an Archived Customer when there are any), each linking to where the item is handled; the Unassigned list; recently issued documents; "Create Drafts" as the primary action.
- **Unassigned list**: grouped by Authorization (label, token value, Transaction count, total kWh, first and last use) with "assign" and "exempt". The "assign" dialog also edits the Label. Transactions without an Authorization appear in the same list grouped by raw token value, with a hint that they can only be dismissed and that creating the Authorization in CitrineOS fixes future ones.
- **Customers**: a table showing the Customer Number, which the search also matches; a detail page with key figures (current Assignments, open Invoices, open amount, last document) above four tabs: the Assignments as a table (Authorization label and token, period, Billing Mode, Tariff or Cost Basis; ended ones greyed), the Customer's documents, the Customer's Transactions, and the master data (Customer Number included, read-only). A new Customer is entered on a page of its own.
- **Assignment**: a page of its own, reached from the Customer: period, Billing Mode, and the Tariff or, for receipt-only, the Cost Basis by period, the household prices, vehicle reference and employer, and the Charging Receipts of this Assignment.
- **Invoicing run**: the pre-check as a warning banner, the Drafts as a list, the PDF preview in a pane beside the list, with the actions in the head of the pane (full screen on a phone).
- **Documents**: one table with filter tabs (all, Invoices, Charging Receipts, open); cancelled and withdrawn documents greyed. The Bookkeeping Export starts here.

### 14.2 Screens not prototyped

They follow the same pattern (sidebar entry, table, detail page). Their placement is an assembly choice (section 21).

- **Authorizations**: every synced Authorization with label, token, status and current Assignment or Exemption; Exemptions are managed here. The Label is edited here; where the Operator's text replaces a CitrineOS name, that name is shown as a hint with a "reset to CitrineOS name" action.
- **Stations**: read-only list (name, protocol) with the Metering Statement as the only editable field; Stations still "not stated" are marked.
- **Tariffs**: list, detail with Price Versions, default marker, archive.
- **Transactions**: the copied Transactions with their condition (section 2.9), with dismiss, restore and release. The list always has a period, by default the last twelve months; it says how many Unassigned and Held Transactions lie outside it and leads to them. The Unassigned list and the Overview tiles cover all periods.
- **Settings**: six sub-pages with a menu beside them: company (master data, bank, payment term, footer texts, logo), tax and values (Tax Regime, Reference Values and Overrides), number ranges, email settings with "Send test email", retention (retention horizon, Purge list), and the read-only User list.

### 14.3 Warnings the UI gives

- Sync older than 24 hours; sync stopped by a schema mismatch.
- Unassigned Transactions in a period when creating documents.
- A net Tariff on an Assignment of a private Customer.
- Saving an Assignment or changing the default Tariff so that a Customer's current Assignments resolve to both Price Kinds: this Customer will get two Invoices per period.
- A VAT rate or Tax Regime change that leaves entered prices unchanged.
- A Cost Basis method change within a year.
- Cancelling a paid Invoice.
- An issued document with a Discrepancy that is not acknowledged (section 5.9).
- A Draft with a blocked line.
- A Transaction of an Archived Customer.
- Receipt-only chosen: the explanation that it is meant for the household case.

There are no email notifications to the Operator.

### 14.4 Rules for every screen

- **Reading and editing are separate.** A page shows data; a User starts an edit with a button. One edit is open at a time, with one Save that names what it saves, and Cancel. A short edit opens in a dialog, a long form turns its section into the form, and what has tables of its own gets a page.
- **Nothing is saved by merely choosing a value** where it affects billing or is a declaration of the Operator, such as the Tariff of an Assignment or the Metering Statement.
- **Every deletion asks for confirmation**, with a button that names the act. A Purge also asks for a typed word.
- **Tables** stand in their own frame with title, count, filters, action and pages, and never hold a form. Loading, empty, no match and failed look different from each other. Amounts and quantities are right-aligned with digits of equal width.
- **Long lists are paged on the server**, 25 rows by default, with search and filters. Page, search and filters are part of the URL. There is no infinite scroll. Short sets (Tariffs, Price Versions, Users) are not paged.
- **Leaving a changed form** that is not in a dialog asks first.

## 15. Architecture, configuration and deployment

Ticket: [Technology stack and deployment](https://github.com/cgiesche/citrineos-billing/issues/12). ADR 0008.

### 15.1 Shape

- One Node.js process (current LTS) in one Docker image serves the web UI, the API, the background poll and PDF rendering. Exactly one instance runs.
- Backend: Fastify. Frontend: React single-page app built with Vite, served as static files by Fastify. API: tRPC, with no published contract.
- UI components: Tailwind CSS with shadcn/ui.
- One repo, one package with server and web as folders, pnpm.
- No job queue, no Redis, no Java, no e-invoice library.

### 15.2 Database

- Its own Postgres container in its own Compose file; never CitrineOS's Postgres server.
- Drizzle ORM; SQL migration files are checked in and applied automatically at startup.
- Issued PDFs with their content hash, and login sessions, live in the database.

### 15.3 Internationalisation

- One message catalogue per language (German, English) as typed files, used by UI, documents and emails alike; library: i18next.
- Legally fixed texts sit in a separate catalogue per Jurisdiction.
- Adding a language requires every Jurisdiction's legal texts in that language.

### 15.4 Instance configuration

Environment variables, validated at startup with one clear error per missing or malformed value. Every secret also accepts a `_FILE` variant.

| Setting | Notes |
| --- | --- |
| Database connection | |
| Public URL | |
| OIDC login client: issuer URL, client id, secret | Discovery |
| Access claim: name and required value | Mandatory; no open mode |
| CitrineOS service client and Hasura endpoint | Client-credentials grant |
| Poll interval | Hourly by default |
| Time zone | Defines all days and printed times; fixed after the first Issue (section 3.6) |
| Jurisdiction | `DE` only in v1 |
| SMTP settings and From address | Optional; without them the instance is download-only |

### 15.5 Deployment and operations

- GitHub Actions builds a multi-arch image (amd64, arm64), published to GitHub Container Registry with semantic version tags.
- An example Compose file joins CitrineOS's Docker network to reach Hasura and the OIDC provider by service name. TLS is terminated by the Operator's reverse proxy. CitrineOS on another host works with the same configuration, since the service only needs two URLs.
- A health endpoint for the Compose healthcheck; structured JSON logs on stdout; sync status and errors in the UI. No metrics or tracing.
- **Tested CitrineOS versions**: exactly one at the start, CitrineOS 2.1.0 (`citrineos-core` tag `v2.1.0`), the release of the Operator's live instance. Others are added only when fixtures for them are recorded.
- The repo is public: no instance hostnames, credentials or Customer data in code, fixtures, issues or documentation.

## 16. Test approach

1. **Unit tests** (Vitest) for the billing rules, with no database: pricing, rounding, VAT, periods, lifecycles, and the fictional Jurisdiction.
2. **Integration tests** against a real Postgres started by Testcontainers, covering API procedures and migrations.
3. **Adapter contract tests** against recorded Hasura introspection and response fixtures per tested CitrineOS version, plus a manually triggered check against a live CitrineOS stack. A test fails the build if the adapter contains a mutation.

Documents are tested on the template input and on text extracted from the rendered PDF, not by pixel comparison. A small Playwright suite covers the main flow (assign, run, review, issue) against a fake OIDC provider.

**Fixture capture comes first.** The first implementation issue of the CitrineOS adapter sets up a test CitrineOS in Docker Compose with a station simulator, provokes a Transaction without an Authorization and an OCPP 2.0.1 Transaction, and records the Hasura responses as fixtures. It also records a plain OCPP 1.6 Transaction from the simulator: every fixture in the repo comes from the test CitrineOS, none from the Operator's live instance. The capture precedes all adapter code, including the first runnable slice (section 22). The changes-after-Issue comparison is tested with altered copies of the fixtures. The simulator is a scripted OCPP client in the repo; the reasons and the capture command are in `test/citrineos/README.md`, what the capture found in `docs/findings/`.

## 17. Calibration law: the Operator's responsibility

Tickets: [Calibration-law rules for kWh billing without signed meter values](https://github.com/cgiesche/citrineos-billing/issues/20), [Station requirements for kWh billing](https://github.com/cgiesche/citrineos-billing/issues/21). ADR 0011.

**Compliance with calibration law (MessEG, MessEV) is the Operator's responsibility, not the system's.** The spec and the user documentation both say so.

- The system never keeps a Transaction off a document, and never changes a price, because of how a Station measures.
- The system is not a calibration-law-compliant billing chain, also not for a Station that does sign its records. It offers no signed-record handling and no verification tool.
- Whether billing by kWh is lawful for a given Station and Customer is the Operator's question to settle, if need be with the calibration authority. The research found that calibration law covers any billing by kWh outside purely private use, that no source accepts unsigned OCPP readings for invoicing changing users, and that the Operator's own constellation (a few known Customers, a Station with a MID meter and unsigned readings) is addressed by no source.
- Invoices and Charging Receipts follow the same rule. The system does not judge whether the authorities' relief for home-charging reimbursement applies to a receipt-only Assignment.
- The Metering Statement is a declaration the system neither checks nor acts on beyond one warning and the wording of the disclosure text.

## 18. Other limitations the documentation states

- OCPP 1.6 is verified against a real Station; OCPP 2.0.1 only against a simulator. The documentation advises comparing the first Transactions of a real 2.0.1 Station with the Station's own display before issuing documents for them. There is no switch or warning in the UI.
- Whether a tax office accepts a Charging Receipt produced by software that the user's own household runs as charging data, or treats it as a self-made statement, is unverified.
- The Hasura role the service uses can write; read-only is enforced in the adapter only.
- CitrineOS's GraphQL schema has no stability promise; an upgrade of CitrineOS can stop the sync until the adapter is updated.
- An emailed document is "handed to the mail server"; receipt is never known.
- Issue is irreversible: the first real Issue fixes Jurisdiction and time zone, uses up numbers and starts a Retention Period. The documentation tells the Operator to run a build that lacks the Cancellation Invoice, the complete Invoice layout or the Operator's document languages against a test instance only (section 22). No switch enforces it.

## 19. Unverified assumptions

### 19.1 Ingestion

Decided in [Unverified ingestion cases](https://github.com/cgiesche/citrineos-billing/issues/19). None was observed on the live instance, which holds one clean OCPP 1.6 Transaction. Every implementation issue that touches a case links to its entry.

UA-1 and UA-2 were checked by the fixture capture against a test CitrineOS 2.1.0 with simulated Stations; the entries below say what it found, and [the findings note](findings/citrineos-2.1.0-fixture-capture.md) holds the detail.

When a check contradicts the reasoning: if the decided behaviour still holds, the adapter is fixed within the build and the entry is updated. If it cannot hold, the build of that case stops, the question goes back to the Operator as a new issue, and the safe outcome ships.

| | Assumption | If it is wrong | Check |
| --- | --- | --- | --- |
| **UA-1** Transactions without an Authorization | A Transaction started with a token unknown to CitrineOS is stored with no Authorization link, and the raw token is readable from the Transaction's event or start record. **Checked: holds in part.** An OCPP 2.0.1 Transaction is stored with no Authorization link. Its token is on no record of the Transaction; CitrineOS holds it only in its log of OCPP messages. An OCPP 1.6 start with an unknown token is refused and stored as no Transaction at all. | The adapter reads the row differently. The behaviour holds either way: an Unassigned Transaction that can only be dismissed. **OCPP 2.0.1: it holds.** The adapter takes the token from the log of OCPP messages, asked only when such a Transaction is there; a token once copied stays, and where the log does not hold it the Transaction is listed without a token. **OCPP 1.6: there is no Transaction** for the behaviour to apply to; the question is back with the Operator in [OCPP 1.6 starts with a token unknown to CitrineOS leave no Transaction](https://github.com/cgiesche/citrineos-billing/issues/69). | Fixture capture: provoke one with a station simulator and record the Hasura response. **Done.** |
| **UA-2** OCPP 2.0.1 meter readings | The start and end readings are the first and last energy register value of the Transaction, reachable through Hasura. **Checked: holds.** The values are the Transaction's meter values, in the unit the Station sent. | Readings cannot be determined and the Transaction is a Held Transaction that can only be dismissed. If register values are not reachable at all, the case goes back to the Operator. **They are reachable; nothing went back.** | Fixture capture with a simulated 2.0.1 Station. **Done.** A simulator shows where CitrineOS puts the values, not what a real Station reports. |
| **UA-3** Changes after Issue | Comparing every copied field but those of the Station and its Location (ADR 0013) detects whatever CitrineOS changes on a finished Transaction, without knowing which changes it makes. | The mark fires too often or not at all. Documents stay untouched in either case; noise is adjusted after the first real months. | Adapter tests with altered copies of the fixtures. |

### 19.2 Legal and tax

Carried from the research tickets. None blocks the build; each is for the Operator and the tax advisor.

- **UL-1** The Strompreispauschale for 2027 (32 ct/kWh) is known from a vendor blog only. It ships only once confirmed from a primary source; until then the Operator enters an Override.
- **UL-2** The Retention Period of 6 years for Charging Receipts and the 3-year horizon were not researched. The research found 10 years for records and procedure documentation; the decision is that data follows its document's period, with no separate 10-year class.
- **UL-3** Whether German auditors expect a GDPdU description file (`index.xml`) with the Bookkeeping Export's CSV files. Adding it later would not change the tables.
- **UL-4** The treatment of the Transaction that crosses the Kleinunternehmer turnover limit within a year.
- **UL-5** The wording of the legal texts in section 13.4 (all but the German disclosure texts).
- **UL-6** Whether invoicing a few known Customers by kWh from a Station with only a MID meter is lawful (section 17).
- **UL-7** GoBD asks for procedure documentation and historised master data. The system freezes master data on each issued document and keeps no general change log; no decision says who writes the procedure documentation.

## 20. Open points

None. The contradictions, gaps and the missing fact found during assembly are settled; the list below records how.

### Differences already settled by a later decision

Recorded so that nobody reads the older wording as still open.

- "Charge point" in the earlier resolutions means Station.
- Days were first defined "in the charge point's time zone"; the ingestion decision replaced that with one time zone per instance.
- The currency was first "from configuration, EUR by default"; the Jurisdiction decision made it the Jurisdiction's.
- The Charging Receipt's sentence about software-generated quantities was replaced by the disclosure text per Station.
- The Charging Receipt was charted as a German feature for employer reimbursement (ADR 0002 still words it so); the Jurisdiction decision made it a core document bound to no purpose. The core Cost Basis texts still name the employer, as decided.
- The Authorization's label was Operator-given in the mapping decision and copied from CitrineOS in the ingestion decision; the Label decision merged them (section 2.2). This was open point O-1.
- The mapping decision gave the Customer a system-generated customer number and the Bookkeeping Export decision introduced none; the Customer Number decision kept it as the one identifier, printed and exported (sections 2.1, 5.4, 5.6, 9). This was open point O-2.
- ADR 0003 defined the VAT derivation for gross and for net Tariffs alone, while one Invoice could hold lines of both; the Price Kind decision gave each Invoice one Price Kind and split the Drafts (sections 2.5, 4.2, 5.4, 7.1). This was open point O-3.
- Operator master data had no full field list, the Invoice did not say where to pay, the Location was synced but not printed, and ADR 0005 named a buyer reference the Customer lacked; the master data decision settled all four (sections 2.1, 5.4 and 6). This was open point O-4.
- No decision said what a Draft does when a Transaction on it becomes held, unpriceable, dismissed or exempt, where the marks on issued documents show and how they clear, or how an Archived Customer is kept free of Transactions that can no longer reach a document; the Discrepancy decision settled all three (sections 2.9, 3.4, 5.1, 5.9, 12.1). This was open point O-5.
- Nothing said which Billing Period the two Drafts at a Tax Regime switch print or where a Transaction across the switch goes, which party data a Cancellation Invoice prints, or whether the time zone can change; the edge-case decision settled all three (sections 3.6, 5.4, 5.5, 7.1). This was open point O-6.
- The exact CitrineOS release of the live instance was unknown; it is 2.1.0, identified by comparing the instance's GraphQL schema with the migrations of each 2.x release, not by reading the image tag (section 15.5). This was open point O-7.
- The Customer's VAT ID is one entry in the generic list of identifiers the Jurisdiction declares.
- "One number range per document type" means two ranges: Cancellation Invoices share the Invoice range.
- The map's Notes and ADR 0008 speak of "8 to 10 years" retention; the retention decision set 8 years for Invoices and 6 for Charging Receipts, with no 10-year class.
- Unknown-token Transactions: creating the Authorization in CitrineOS helps future Transactions; existing ones can only be dismissed.

## 21. Choices made during assembly

Small points the tickets left to spec assembly or that follow directly from a decision. None is recorded as a decision elsewhere.

- **Navigation beyond the four prototyped entries.** The sidebar gains Transactions, Authorizations, Stations, Tariffs and Settings below Overview, Customers, Invoicing run and Documents. On a phone the tab bar keeps the four prototyped entries and adds "More" for the rest.
- **Placement** of the Purge list, the User list, Overrides and the retention horizon under Settings; Exemptions under Authorizations.
- **A Transactions screen**, since Held and Dismissed Transactions need a place to be released and restored.
- **The retention horizon** is a business setting in the UI, not an environment variable.
- **Content hash**: SHA-256 of the stored PDF.
- **Payment status of corrected Invoices**: a cancelled Invoice is neither open nor overdue; a Cancellation Invoice has no payment status.
- **Environment variable names** are not fixed here; the first implementation issue that reads configuration fixes them.
- **Legal text wording** in section 13.4 (see UL-5).

## 22. Build order

Ticket: [Build order and implementation issues](https://github.com/cgiesche/citrineos-billing/issues/23), whose resolution holds the list of implementation issues and their blockers.

- **Cut**: vertical slices. Each implementation issue is a thin path through database, API and UI that a User can try when it is done; one agent session, one pull request, with its tests. A slice that looks larger is split before its issue is created.
- **Start**: the skeleton (process, Postgres, configuration check, OIDC login, layout, message catalogue, CI, image build) and the fixture capture (section 16) run in parallel. The first runnable slice follows both: sync of finished OCPP 1.6 Transactions, a Customer, one invoiced Assignment, the default Tariff with one Price Version, an Invoice Draft for one Customer and a free Billing Period, Issue under regular VAT in German, and the stored PDF.
- **Afterwards** issues run in parallel wherever no blocker links them. Among unblocked issues the preference is: Invoices up to a usable month, then Charging Receipts, then Delivery and exports, then retention and operations.
- **Jurisdiction interface**: the first slice keeps the German rules in one module; the interface, the Reference Values and the fictional test Jurisdiction are extracted from it once one Invoice works end to end.
- **Languages**: every slice after the first writes its UI texts in German and English at once. One issue backfills the first slice and adds the English documents.
- **First real use**: no real document is issued before the Invoice path is complete (sync operation, attribution, Held Transactions, Tariffs, master data and layout, Jurisdiction, Price Kind, Draft behaviour, invoicing run, Cancellation Invoice and payment status) and the English documents exist. Charging Receipts are issued for real only once Withdrawal exists.
- **Each issue contains**: what a User can do when it is done; the sections of this document and the ADRs it implements; acceptance criteria as checkable statements; the tests required, by layer; what is explicitly not in it; links to UA-1, UA-2 or UA-3 where it touches one; its blockers as GitHub dependencies. It holds no file paths and no code and uses the vocabulary of `CONTEXT.md`.
- **Labels**: `ready-for-agent`, with blocking shown only through dependencies. `ready-for-human` for the three that need the Operator: the manual check against the live CitrineOS, publishing the image to the registry, and confirming the legal text wording (UL-5).
- **Home**: the implementation issues hang under one parent issue "Build v1", not under the wayfinding map.
