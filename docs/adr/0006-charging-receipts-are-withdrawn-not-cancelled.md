# Charging Receipts are withdrawn and replaced, not cancelled by a document

An issued Invoice is corrected by a Cancellation Invoice that negates it (ADR 0004). An issued Charging Receipt is corrected by Withdrawal: the Operator withdraws it with a reason, its Transactions are released, and the replacement Charging Receipt prints which receipt it replaces. A Charging Receipt creates no receivable, so there is nothing to negate, and a numbered negative document would look like the invoice correction that § 14c UStG makes us keep it apart from. Reusing the Cancellation Invoice mechanism would have given one correction flow for both document types, at the price of a second non-invoice document type with no legal function.

A Charging Receipt covers exactly one receipt-only Assignment and never crosses a calendar year. Vehicle reference, employer text and Cost Basis live on the Assignment (ADR 0001, ADR 0002), and the Cost Basis method and the Strompreispauschale are fixed per calendar year; a per-Customer receipt would mix vehicles and methods and need per-year subtotals.

## Consequences

- There is no cancellation document for Charging Receipts; a withdrawn receipt stays stored and readable, and the employer learns of the correction from the replacement's "replaces no. X of date Y" note.
- Charging Receipts have their own number range, separate from Invoices and Cancellation Invoices.
- A Receipt Period spanning New Year yields two Drafts.
- A card replaced within a month gives the same vehicle two Charging Receipts for that month.
- Withdrawing every Charging Receipt of a calendar year lifts the lock on that year's Cost Basis method.
