# A Jurisdiction is a code module with shipped Reference Values and Operator Overrides

Everything that depends on a country's law sits behind one interface, implemented by one code module per Jurisdiction that ships with the service. The module holds dated tables (Reference Values: VAT rates, statutory flat rates, retention periods) and rule functions (the Tax Regimes, the mandatory fields and notices per regime, the party identifiers, the check on the number format, the boundary a Receipt Period must not cross, additional Cost Basis options, the legal texts in every offered language, the currency). An instance has exactly one Jurisdiction, set by configuration and fixed once the first document is issued. Germany is the only Jurisdiction in the product; a fictional one in the test suite proves that the core holds no German rule.

A seam made of data alone would have needed a rule language for conditions such as "mandatory under this Tax Regime". Code alone would have hidden the values that change yearly. Reference Values ship with the release so that a typo cannot reach a legal document unnoticed, but the Operator can enter an Override with a reason, because waiting for a release to learn a new year's rate would block issuing.

Cancel-in-full-and-reissue (ADR 0004), Withdrawal (ADR 0006) and the number ranges stay core behaviour for every Jurisdiction, which supplies only names, texts and a format check. A variable correction model was rejected as specifying something no country has asked for yet.

## Consequences

- A country whose law demands partial credit notes or gapless numbering cannot be added without changing the core.
- The Charging Receipt is a core feature in every Jurisdiction, with household supplier price and quantity only as core Cost Basis options; a Jurisdiction adds statutory ones.
- Only numbers can be overridden. Rules and legally fixed texts change only with a release.
- An Override keeps winning when a later release ships a value for the same period; the settings screen shows both. A period with neither a Reference Value nor an Override blocks Issue of the affected Drafts.
- Cross-border tax cases (e.g. reverse charge) are rules inside a Jurisdiction, not a second Jurisdiction per Customer.
- There is no e-invoice hook in the interface (ADR 0005).
- Adding a language requires every Jurisdiction's legal texts in that language.
