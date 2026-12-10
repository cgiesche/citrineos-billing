# Receipt-only Assignments are valued by a Cost Basis, never by a Tariff

A Tariff prices Transactions of invoiced Assignments only. A receipt-only Assignment carries a Cost Basis instead: the yearly Strompreispauschale, the household supplier's price as entered by the Operator, or quantity only. A Charging Receipt exists to support tax-free employer reimbursement, and the BMF letter of 11 November 2025 accepts only the household's supplier price or the Strompreispauschale as the price for home charging; a price the Operator sets for itself is not an accepted basis. Reusing Tariffs for both document types would have been simpler, but it would print prices on Charging Receipts that an employer may not reimburse.

## Consequences

- A receipt-only Assignment has no Tariff, and an invoiced Assignment has no Cost Basis.
- The Strompreispauschale is jurisdiction data with one value per calendar year, shipped with the system and overridable by the Operator; a year without a value blocks issuing instead of falling back to another year.
- The Cost Basis method is tied to the calendar year: it changes on a 1 January, and a change within a year is blocked once a Charging Receipt for that year is issued.
- The household supplier price is a single Operator-entered price per kWh with a valid-from day; base-fee shares and dynamic-tariff averages are worked out by the Operator, not by the system.
- Receipt-only is in effect the household case. A user who pays the Operator is invoiced and hands the Invoice to the employer; the UI says so but does not enforce it.
