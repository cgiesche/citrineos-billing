# CitrineOS Billing

An external billing extension for a CitrineOS charging station management system: it turns charging transactions into customer-facing billing documents.

## Language

**Operator**:
The charge point operator who runs one instance of this system against one CitrineOS server and issues all documents.
_Avoid_: Tenant, admin, CPO

**User**:
A person who logs in and acts for the Operator; every User may do everything, and a Customer is never a User. Acts described as the Operator's are carried out by a User.
_Avoid_: Admin, account, staff, operator (for the person)

**Customer**:
A private person or a business whose Transactions the Operator's billing documents state. It is the recipient of every document but a Charging Receipt addressed to an employer, where it is the sender. A company-car driver is the Customer, their employer is not.
_Avoid_: Client, account, user, vehicle owner

**Customer Number** (Kundennummer):
The number the system gives a Customer on creation and never changes or hands out again; it identifies the Customer on every issued document and in the Bookkeeping Export.
_Avoid_: Debtor number, account number, Customer id

**Customer Reference** (Ihr Zeichen):
The Customer's own reference for the Operator's Invoices, such as a cost centre or an order number; it is printed on Invoices and Cancellation Invoices and never on a Charging Receipt.
_Avoid_: Buyer reference, order number, purchase order

**Archived Customer**:
A Customer the Operator has taken out of use while issued documents of theirs are still within their Retention Period: hidden from everyday work, without Assignments, new documents or emails, but with every issued document intact. It is archived only once none of its Transactions can still reach a document; if one turns up later, the Operator restores the Customer or dismisses the Transaction. The Operator can restore it. A Customer without issued documents is deleted instead.
_Avoid_: Deleted Customer, inactive, anonymised, blocked

**Authorization**:
A CitrineOS identification token (e.g. an RFID card) that starts charging transactions; at any moment it belongs to at most one Customer.
_Avoid_: Token, card, tag

**Label**:
The name of an Authorization as shown and printed: the Operator's own text where given, otherwise the name CitrineOS holds for it, otherwise the token value.
_Avoid_: Name, alias, nickname, Override

**Assignment** (Zuordnung):
The Operator's statement that an Authorization belongs to one Customer for a period of whole days, with one Billing Mode; a Transaction is attributed through the Assignment covering the day it started.
_Avoid_: Mapping, link

**Exemption**:
The Operator's statement that an Authorization is not billed for a period of whole days (e.g. the Operator's own card); an Authorization is on any day assigned, exempt, or neither.
_Avoid_: Internal Customer, Operator Customer, whitelist

**Billing Mode**:
Which kind of document an Assignment's Transactions end up on: invoiced (an Invoice) or receipt-only (a Charging Receipt), never both.
_Avoid_: Customer type, tariff

**Tariff** (Tarif):
A named price list of the Operator that prices the Transactions of invoiced Assignments; one Tariff is the default, an Assignment may name another. CitrineOS's own price data is always called "CitrineOS tariff" and plays no part.
_Avoid_: Price list, rate, price plan

**Price Kind**:
Whether a Tariff's prices include VAT (gross) or exclude it (net); set when the Tariff is created and never changed. It has no effect under a Tax Regime without VAT.
_Avoid_: Gross/net flag, price type

**Price Version**:
The prices of a Tariff valid from a given day; the version in force on the day a Transaction started prices the whole Transaction.
_Avoid_: Price change, tariff period

**Cost Basis**:
How a receipt-only Assignment values the energy on a Charging Receipt: the household supplier's price or quantity only, which are always available, or a statutory flat rate the Jurisdiction adds (in Germany the yearly Strompreispauschale). It takes the place a Tariff has for invoiced Assignments.
_Avoid_: Receipt tariff, reimbursement rate

**Transaction**:
One charging session recorded by CitrineOS, with its energy delivered, time span and location.
_Avoid_: Session, charge

**Station** (Ladestation):
One charging device as CitrineOS records it; its name is printed on every document that holds its Transactions. It has one or more EVSEs.
_Avoid_: Charge point, charger, wallbox

**EVSE** (Ladepunkt):
The part of a Station that charges one vehicle at a time. A document names it by its public EVSE ID, or by its number where the Station has several and no such ID is known.
_Avoid_: Connector, outlet, socket

**Metering Statement** (Messangabe):
The Operator's own declaration of how a Station measures energy: signed records, conformity-assessed meter, or not stated. The system neither checks it nor stops a document because of it; it only decides which warning the Operator sees and how a document words where its quantities come from.
_Avoid_: Calibration status, compliance flag, certification, meter type

**Invoice** (Rechnung):
A tax document by which the Operator bills one Customer for the Transactions of one Billing Period; it creates a receivable. Under a Tax Regime with VAT it lies within one Price Kind, so a Customer with gross and net Tariffs gets two Invoices for a period. A Transaction is on at most one Invoice that is a Draft or issued and not cancelled.
_Avoid_: Bill

**Billing Period** (Abrechnungszeitraum):
The span of whole days an Invoice covers, by default the previous calendar month; a Transaction belongs to the period its start day falls in. Where a Tax Regime switch splits the Transactions over two Invoices, each Invoice's period is cut at the switch day.
_Avoid_: Invoice run, cycle

**Draft** (Entwurf):
An Invoice or Charging Receipt before Issue: it has no number and no legal standing, follows Tariff, Cost Basis and Assignment changes, and can be deleted. It always has at least one line; a line whose Transaction became held or lost its price is blocked and keeps the Draft from Issue.
_Avoid_: Preview, pro forma

**Issue** (Ausstellen):
The Operator's irreversible act that turns a Draft into an Invoice or a Charging Receipt: it assigns the number and document date, freezes every line and all party data, and stores the PDF as the original. Sending and payment are facts recorded on an issued document, not further states.
_Avoid_: Finalize, post, book

**Delivery** (Zustellung):
One recorded attempt to hand an issued document to its Customer, by email or by download; a document can have many, and none is ever changed or removed. An emailed Delivery records that the mail server accepted or refused the message, never that the Customer received it.
_Avoid_: Dispatch, shipment, notification, sent status

**Cancellation Invoice** (Stornorechnung):
The only correction of an issued Invoice: a numbered document that names the original, negates it in full and releases its Transactions; it cannot itself be cancelled. A changed Invoice is always a new Invoice.
_Avoid_: Gutschrift, credit note, correction, Rechnungskorrektur

**Jurisdiction**:
The country whose law governs every document of an instance; there is one per instance, it is fixed once the first document is issued, and every issued document records it.
_Avoid_: Country, locale, region

**Reference Value**:
A dated number that the law or an authority publishes and the system ships with its Jurisdiction, such as a VAT rate or the Strompreispauschale.
_Avoid_: Constant, default, setting

**Override**:
The Operator's own dated value, with a reason, that replaces a Reference Value or fills in a missing one; it wins until the Operator removes it.
_Avoid_: Custom value, correction

**Tax Regime**:
One of the ways of charging VAT that the Jurisdiction defines (in Germany regular VAT or Kleinunternehmer, § 19 UStG), chosen by the Operator as a dated setting; the day a Transaction ended decides its regime and an Invoice lies within one regime.
_Avoid_: Tax mode, VAT setting

**Uninvoiced Transaction**:
A priceable Transaction of an invoiced Assignment that no Draft and no issued, uncancelled Invoice holds. "Open" is reserved for the payment status of an Invoice.
_Avoid_: Open Transaction, pending, unbilled

**Charging Receipt** (Ladebeleg):
A non-invoice statement of the Transactions of one receipt-only Assignment, valued by its Cost Basis; it never creates a receivable, shows no VAT and has its own number range. Its typical use is submission to an employer for reimbursement, but it is available in every Jurisdiction and bound to no purpose. A Transaction is on at most one Charging Receipt that is a Draft or issued and not withdrawn.
_Avoid_: Receipt (unqualified), Beleg, expense report

**Sender and Recipient** (Absender, Empfänger):
From whom and to whom a Charging Receipt is addressed, derived from whether the Assignment names an employer: with one, from the Customer to the employer; without one, from the Operator to the Customer. Neither says who issues it, which is always the Operator, nor whom a Delivery goes to, which is the Customer.
_Avoid_: Issuer (for the sender), Customer (for the recipient)

**Receipt Period** (Belegzeitraum):
The span of whole days a Charging Receipt covers, by default the previous calendar month and never crossing a boundary the Jurisdiction sets (in Germany the calendar year); a Transaction belongs to the period its start day falls in. Billing Period is for Invoices only.
_Avoid_: Billing Period (for Charging Receipts)

**Withdrawal** (Zurückziehen):
The only correction of an issued Charging Receipt: the Operator withdraws it with a reason, which releases its Transactions; there is no cancellation document, and a replacement Charging Receipt names the one it replaces.
_Avoid_: Cancellation, Storno (those belong to Invoices)

**Unreceipted Transaction**:
A Transaction of a receipt-only Assignment that can be valued and that no Draft and no issued, unwithdrawn Charging Receipt holds; the counterpart of an Uninvoiced Transaction.
_Avoid_: Uninvoiced Transaction (for receipt-only Assignments), open, pending

**Unassigned Transaction**:
A Transaction that neither an Assignment nor an Exemption covers and that the Operator has not dismissed; it cannot appear on any document.
_Avoid_: Orphan, unmapped

**Held Transaction**:
A Transaction the system keeps off every issued document because its energy quantity is in doubt: a meter reading is missing, the readings run backwards, or they contradict the total CitrineOS reports. The Operator can release it when both readings exist, or dismiss it; a quantity is never entered by hand.
_Avoid_: Flagged, needs review, implausible, invalid

**Dismissed Transaction**:
A single Transaction the Operator has explicitly excluded from all documents, with a reason; the Operator can restore it.
_Avoid_: Deleted, ignored, cancelled

**Discrepancy** (Abweichung):
A recorded difference between an issued document and the current data, raised when a sync changes a Transaction on it, when an Assignment or Exemption change takes a Transaction away from it, or when the household price behind a Charging Receipt line changes. A change to a Station or its Location raises none. It never changes the document; it ends when the document is cancelled or withdrawn, when the data matches again, or when the Operator acknowledges it.
_Avoid_: Flag, mark, changed after Issue, warning, conflict

**Retention Period** (Aufbewahrungsfrist):
The time the law obliges the Operator to keep an issued document and the data it was made from; a Reference Value per kind of document, counted from the end of the calendar year of Issue. Data on no issued document has a retention horizon set by the Operator instead.
_Avoid_: Deletion period, expiry, archive period

**Bookkeeping Export** (Buchhaltungsexport):
The Operator's extract of every document issued within a span of days, as tables together with the original PDFs, for the tax advisor and for a tax audit; it covers Invoices, Cancellation Invoices and Charging Receipts and changes nothing. It is neither a Delivery nor the per-Customer data export nor a backup.
_Avoid_: Audit export, DATEV export, report, backup

**Purge** (Löschung):
The Operator's irreversible act that removes documents and data whose Retention Period has ended; nothing is ever removed without it. A purged document leaves its number, kind, date of Issue and the Purge itself behind, and nothing about the Customer.
_Avoid_: Cleanup, anonymisation, deletion (for retained data), archiving
