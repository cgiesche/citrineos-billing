# v1 issues plain PDF Invoices, but the Invoice model carries EN 16931 semantics

v1 produces ordinary PDF Invoices only: no ZUGFeRD, no XRechnung, and no PDF/A requirement for the archive. The stored original is the PDF rendered at issue, kept with a content hash and never rendered again. The Invoice model nevertheless stores what EN 16931 needs: seller and buyer identifiers, buyer reference, unit codes, VAT breakdown per rate and category, payment terms. The German E-Rechnung duty applies to domestic B2B only, from 2028 (2027 above 800,000 EUR turnover), and exempts private Customers, Invoices up to 250 EUR and Kleinunternehmer, which covers nearly everything a small Operator issues. Hybrid ZUGFeRD is the fragile part of every candidate pipeline and needs yearly format upkeep. Shipping it now would spend effort on an output nobody is yet obliged to send; ignoring it in the model would force a remodel of issued-document data later.

## Consequences

- E-invoice output becomes a later output format on an unchanged model. PDF/A-3 arrives with it and applies to Invoices issued from then on.
- GoBD is met by immutability and the hash, not by the file format.
- The choice of PDF engine is not narrowed by this decision.
- Nobody owns yearly ZUGFeRD and XRechnung updates in v1.
