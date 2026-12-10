# An issued Invoice is corrected only by full cancellation and a new Invoice

An issued Invoice is never edited. The single correction instrument is the Cancellation Invoice (Stornorechnung): a numbered document from the same range that names the original's number and date, repeats its lines with negated amounts and releases its Transactions, so that they are Uninvoiced again. The Operator then fixes the cause (Tariff, Assignment, Customer data) and issues a new Invoice. German law also allows a partial correction document that amends single fields or lines of the original (Rechnungsberichtigung, § 31 Abs. 5 UStDV); we do not build it. At tens of Customers a full cancellation costs one extra document, while partial corrections would add a second document logic, line-level references to the original and a harder answer to "what is the valid state of this Invoice".

## Consequences

- A Transaction is on at most one Invoice that is a Draft or issued and not cancelled; this rule, not period bookkeeping, prevents double invoicing.
- Even a wrong address is fixed by cancelling and reissuing.
- A Cancellation Invoice has no draft: the Operator confirms with a mandatory reason and it is issued at once. It cannot itself be cancelled.
- Cancelling a paid Invoice is allowed with a warning; refunds happen outside the system.
- When an Assignment change makes an issued Invoice inconsistent, the Invoice is only flagged; the Operator decides whether to cancel.
- The word "Gutschrift" is never used for any of this.
