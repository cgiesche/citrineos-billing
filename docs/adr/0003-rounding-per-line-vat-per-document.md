# Amounts are rounded per Transaction line, VAT is derived once per document and rate

Each Tariff declares whether its prices are gross or net. A Transaction's amount is quantity (kWh, 3 decimals) times unit price plus the optional flat fee, rounded commercially to the cent on the line. Lines are summed, and VAT is then derived once per document and VAT rate from that sum: extracted from the total for gross Tariffs, added to the total for net Tariffs. German price law (PAngV) requires gross prices towards consumers, while EN 16931 calculates from net and demands tax exact to the cent. Rounding per line keeps every line verifiable against its meter readings and makes the lines add up to the total; deriving VAT only once avoids cent differences between the line sum and the tax amount. The alternative, rounding only on the document total, is closer to EN 16931 but shows lines that do not visibly add up.

## Consequences

- An entered price is never recalculated. When the VAT rate changes or the Operator switches between regular VAT and Kleinunternehmer, a gross price stays what the Customer pays and a net price stays net; the Operator adds a new Price Version if the price should move.
- Under Kleinunternehmer the gross/net flag has no effect: the entered price is the price and no VAT is shown.
- The VAT rate is jurisdiction data with validity dates, picked by the day the Transaction ended. A document spanning two rates carries one VAT block per rate.
- An Invoice under a Tax Regime with VAT lies within one Price Kind (gross or net). A Customer whose Transactions resolve to gross and to net Tariffs gets one Invoice per Price Kind for the same Billing Period, so every Invoice has exactly one VAT derivation per rate. Mixing both kinds on one Invoice was rejected: its amount column would hold gross and net amounts side by side and each VAT block would be the sum of two separately rounded figures.
- The Price Kind of a Tariff is set at creation and never changed, so a Tariff's Price Versions are all of one kind and no open Draft changes kind by an edit of the Tariff.
- A net Tariff on an Assignment of a private Customer is allowed with a warning.
- Unit price, quantity and amount are stored on the document line when the document is issued; nothing re-prices afterwards.
