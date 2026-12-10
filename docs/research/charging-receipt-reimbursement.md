# Requirements for Charging Receipts for employer reimbursement (Germany)

Research for issue #4. Status of the rules: 10 December 2026.

This is fact-finding for a software spec, not tax advice. Tax treatment depends on the individual case; the employer's payroll office or tax adviser decides what they accept. Claims are cited; anything not confirmed from a primary source is marked **[unverified]** or **[secondary]** and collected in [Not verified](#not-verified).

## Short answer

- There is **no statutory list of mandatory fields** for a Charging Receipt. The rules are administrative guidance (a BMF letter), and they regulate what the employer may reimburse tax-free and what must be proven, not the form of the document.
- What must be proven depends on **who bore the electricity cost and where**:
  - **Home charging** (the user's own household pays the electricity): the charged **kWh must be proven by a separate meter**; the **price** is either the household's own electricity tariff (proven by the supplier contract or bill, never by a self-made statement) or the annual **Strompreispauschale** (34 ct/kWh for 2026).
  - **Charging at a third party** (the user pays an Operator who is not their own household): the employer may reimburse the **actual costs proven by receipts** ("anhand von Belegen"). The price basis is what the user actually paid.
- Monthly flat rates without proof (15 to 70 EUR) ended on 31 December 2025.
- A Charging Receipt should **not show VAT separately**. Gross amounts are safe; a separate VAT amount on a second document next to an Invoice, or on a document where no taxable supply took place, risks the issuer owing that VAT.

## Sources

Primary:

| Key | Source |
| --- | --- |
| BMF-2025 | BMF letter of 11 November 2025, "Steuerbefreiung nach § 3 Nummer 46 EStG und Pauschalierung der Lohnsteuer nach § 40 Absatz 2 Satz 1 Nummer 6 EStG; Steuerliche Behandlung der vom Arbeitnehmer selbst getragenen Stromkosten", GZ IV C 5 - S 2334/00087/014/013, BStBl 2025 I p. 1929. [PDF](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Lohnsteuer/2025-11-11-selbst-getragenen-stromkosten.pdf?__blob=publicationFile&v=4), [landing page](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Lohnsteuer/2025-11-11-selbst-getragenen-stromkosten.html). Read in full. Cited by margin number (Rn.). |
| BMF-2026 | BMF letter of 21 July 2026, amending Rn. 19 and 20 of the BMF letter of 5 November 2021 because of the Strompreispauschale, GZ IV C 6 - S 2177/00016/042/056 and IV C 5 - S 2334/00087/015. [PDF](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Einkommensteuer/2026-07-21-nutzung-betriebliches-kfz-privat.pdf?__blob=publicationFile&v=5). Read in full. It covers business owners (profit determination), not employees. |
| EStG | [§ 3 EStG](https://www.gesetze-im-internet.de/estg/__3.html) Nr. 46 and Nr. 50. |
| LStDV | [§ 4 LStDV](https://www.gesetze-im-internet.de/lstdv/__4.html) Abs. 2 Nr. 4 (payroll account records). |
| UStG | [§ 14 UStG](https://www.gesetze-im-internet.de/ustg_1980/__14.html), [§ 14c UStG](https://www.gesetze-im-internet.de/ustg_1980/__14c.html), [§ 33 UStDV](https://www.gesetze-im-internet.de/ustdv_1980/__33.html). |
| UStAE | Umsatzsteuer-Anwendungserlass, consolidated version as of 13 November 2026, [PDF](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/Umsatzsteuer-Anwendungserlass/Umsatzsteuer-Anwendungserlass-aktuell.pdf?__blob=publicationFile&v=117). Abschnitt 14.1 Abs. 1 and 14c.1 Abs. 4 read. |
| Destatis | Press release no. 345 of 30 September 2026, [household electricity prices, first half of 2026](https://www.destatis.de/DE/Presse/Pressemitteilungen/2026/09/PD26_345_61243.html); table [61243-0001](https://genesis.destatis.de/datenbank/online/statistic/61243/table/61243-0001). |

Administrative guidance of one federal state (authoritative for Bavarian tax offices, persuasive elsewhere):

| Key | Source |
| --- | --- |
| LfSt-BY | Bayerisches Landesamt für Steuern, Verfügung of 18 June 2026, S 2334.1.1-73/11 St36 (question-and-answer list on BMF-2025). Read as the full-text reproduction at [IWW, Abruf-Nr. 255263](https://www.iww.de/quellenmaterial/id/255263); the original on an official Bavarian site was not found. |

Secondary (practice and commentary):

| Key | Source |
| --- | --- |
| BStBK | Bundessteuerberaterkammer, submission to the BMF of 3 February 2026, [PDF](https://www.bstbk.de/downloads/bstbk/presse-und-kommunikation/stellungnahmen/BStBK_2026-02_2026-02-03_Eingabe_Auslagenersatz_Ladestrom.pdf). |
| Haufe | Haufe Personal, ["Elektrofahrzeuge: Aufladen im Betrieb und zuhause"](https://www.haufe.de/personal/entgelt/elektro-dienstwagen-privates-aufladen_78_426076.html), 24 November 2025 with editorial note of 13 February 2026. |
| KPMG | KPMG Global Mobility Services newsletter, January 2026, [PDF](https://assets.kpmg.com/content/dam/kpmgsites/de/pdf/newsletter/global-mobility-services-news/gms-nl-januar-2026-elektromobilitaet.pdf). |
| EbnerStolz | Ebner Stolz, ["Handlungsbedarf bei der Erstattung von Home Charging-Stromkosten"](https://www.ebnerstolz.de/de/unser-angebot/leistungen/steuerberatung/umsatzsteuer/erstattung-stromkosten-arbeitnehmer-99609.html) (VAT view). |
| Navit | Navit (a charging-billing vendor), ["Strompreispauschale 2027"](https://www.navit.com/blog-de/strompreispauschale-2027). Vendor blog, low trust. |

DATEV: no publicly reachable DATEV help page on this topic was found; DATEV-specific practice is not covered.

## 1. Current tax rules

### Legal basis

- Reimbursing electricity costs that the employee bore for a **company car that may also be used privately** is tax-free **Auslagenersatz under § 3 Nr. 50 EStG** (BMF-2025 Rn. 26). § 3 Nr. 50 exempts "die Beträge, durch die Auslagen des Arbeitnehmers für den Arbeitgeber ersetzt werden (Auslagenersatz)" (EStG).
- It is **not** the § 3 Nr. 46 exemption, despite the letter's title. § 3 Nr. 46 covers charging at the employer's premises and a lent company charging device, and explicitly not the electricity drawn at the employee's home (BMF-2025 Rn. 16, 22).
- For an employee's **private** vehicle, reimbursed electricity is taxable wage (BMF-2025 Rn. 25). A Charging Receipt is only useful for reimbursement in the company-car case.
- Covered vehicles: battery-electric and externally chargeable hybrid vehicles (BMF-2025 Rn. 6 to 9).

### Until 31 December 2025

The BMF letter of 29 September 2020 (BStBl I p. 972) allowed monthly flat rates without any proof, between 15 and 70 EUR depending on vehicle type and on whether the employer offered charging (BStBK p. 1). BMF-2025 replaced that letter. The flat rates applied for the last time to regular wages for pay periods ending before 1 January 2026 and to other payments received before 1 January 2026 (BMF-2025, Anwendungsregelung).

### From 1 January 2026

BMF-2025 applies to all open cases and, for the charging rules, to the period up to 31 December 2030 (Anwendungsregelung; Rn. 4). Section 3 of the letter governs electricity costs borne by the employee:

- **Quantity** (Rn. 27): for home charging, "ist die Strommenge mittels eines gesonderten stationären oder mobilen (beispielsweise wallbox- oder fahrzeuginternen) Stromzählers nachzuweisen."
- **Price, option 1: actual costs** (Rn. 28, 29): the individual (fixed) price from the employee's contract with the electricity supplier, plus a pro-rata share of the base fee (Grundpreis). "Ein Nachweis des individuellen Strompreises im Rahmen eines Eigenbelegs durch den Arbeitnehmer ist nicht zulässig." With a dynamic tariff, the average monthly cost per kWh including the pro-rata base fee may be used. With a private photovoltaic system feeding the charger, the household's contractual supplier tariff may be used.
- **Price, option 2: Strompreispauschale** (Rn. 30): for 1 January 2026 to 31 December 2030, in all cases including dynamic tariffs and photovoltaics, the Destatis total household electricity price may be used (table 61243-0001, average price including taxes, levies and surcharges, consumption band 5,000 to under 15,000 kWh per year, value for the **first half of the previous year**, **rounded down to full cents**), multiplied by the proven kWh. For 2026: 34.36 ct, so **34 ct/kWh**. The flat price settles all electricity costs from using the home charger.
- **Choice** (Rn. 30): actual costs or Strompreispauschale, exercised uniformly for the calendar year.
- **Third-party electricity** (Rn. 31): "Ein zusätzlicher Auslagenersatz der anhand von Belegen nachgewiesenen tatsächlichen Kosten für den von einem Dritten (z. B. an einer öffentlichen Ladesäule) bezogenen Ladestrom ist zulässig."

The letter's example calls the result a maximum ("höchstens 1.020 Euro" for 3,000 kWh at 34 ct), so the Strompreispauschale is a ceiling for the tax-free amount, not a fixed reimbursement the employer must pay (BMF-2025 Rn. 30, example).

### Clarifications during 2026

LfSt-BY answers practical questions on BMF-2025:

- No MID or calibration-law compliant meter is needed for wage-tax purposes (no. 1.1).
- Proof of quantity "muss sich aber unmittelbar und unveränderlich aus den Ladedaten ergeben, beispielsweise als Screenshot, Foto, App-basiert, aus den Protokollen der Wallboxen oder den fahrzeuginternen Auswertungen. Eigenbelege des Arbeitnehmers (u.a. Angabe der Strommenge) oder änderbare Excel-Aufstellungen sind nicht zulässig" (no. 2.1).
- Several vehicles at one charge point need no second wallbox: "Entscheidend ist, dass der einzelne Ladevorgang dem entsprechenden Fahrzeug zugeordnet werden kann" (no. 2.2).
- Monthly settlement is not required for tax purposes; the reimbursement must be recorded and proven in the payroll run in which it is paid (no. 3.1).
- The choice between actual costs and Strompreispauschale is exercised per calendar year, uniformly for all company cars given to that employee (no. 4.1). In the wage-tax procedure the employer must apply the method the employee asks for, unless employment-law arrangements say otherwise (no. 4.2).
- Charging losses belong to the charging event and may be reimbursed (no. 5.1). Energy measured at the charge point, which includes losses, is therefore a usable quantity.

BMF-2026 mirrors the same rules for business owners charging a business vehicle at home, and states for that context: "Dieser Zähler muss nicht eichrechtskonform sein" (Rn. 19 as amended).

### Announced or expected beyond 2026

- The framework runs until 31 December 2030 (BMF-2025 Rn. 4, 30).
- **Strompreispauschale for 2027**: derived from the Destatis value for the first half of 2026. Destatis published the figures on 30 September 2026 (overall household average 37.97 ct/kWh; Destatis). The value for the relevant band is reported as 32.14 ct, giving **32 ct/kWh for 2027** (Navit) **[secondary, unverified]**: the band value could not be read from Destatis directly, and no BMF publication stating the 2027 value was found. The BMF letter does not promise an annual announcement; the value follows mechanically from the table.
- BStBK asked the BMF on 3 February 2026 to return to true flat rates. No BMF reaction, transitional rule or announced change for employees was found. The monthly flat rates have not been reinstated as of this date.

## 2. Accepted cost bases and their evidence

| Cost basis | When | Quantity evidence | Price evidence | Source |
| --- | --- | --- | --- | --- |
| Actual price, fixed tariff | Home charging | kWh from a separate stationary or mobile meter | Supplier contract or bill showing price per kWh and base fee; no self-made statement | BMF-2025 Rn. 27, 28 |
| Actual price, dynamic tariff | Home charging | Same; kWh must be attributable to calendar months | Average monthly cost per kWh including pro-rata base fee, from the supplier's statements | BMF-2025 Rn. 28 |
| Household tariff with photovoltaics | Home charging | Same | Contractual supplier tariff (or monthly average if dynamic), pro-rata base fee | BMF-2025 Rn. 29 |
| Strompreispauschale (statutory flat price per kWh) | Home charging, 2026 to 2030 | Same; the flat price replaces price evidence only, never quantity evidence | None; the value comes from Destatis (2026: 34 ct) | BMF-2025 Rn. 30 |
| Actual costs paid to a third party | Charging at a third party's charge point | Whatever the receipt shows | The receipt itself ("Belege") | BMF-2025 Rn. 31 |

Notes:

- The Strompreispauschale is worded for "Stromkosten des Arbeitnehmers aus der Nutzung einer häuslichen Ladevorrichtung" (Rn. 30). Rn. 31 treats third-party electricity separately at actual documented cost. Applying the flat price to electricity bought from a third-party Operator is not provided for. **[interpretation of the wording; no source addresses a small private Operator explicitly]**
- "Pro-rata base fee" has no prescribed formula in BMF-2025.
- The method (actual or flat) is chosen between employer and employee per calendar year, not by the Operator.

## 3. Evidence per charging event

What the sources actually require, versus what is merely useful:

| Item | Required? | Source and remarks |
| --- | --- | --- |
| Metered kWh | **Yes** | BMF-2025 Rn. 27. Core of every method for home charging. |
| Separate meter | **Yes**, stationary or mobile, wallbox or in-vehicle | BMF-2025 Rn. 27. The household main meter alone is not enough. |
| MID or calibration-law conformity of the meter | No, for wage tax | LfSt-BY no. 1.1; BMF-2026 Rn. 19 (business owners). Calibration law for selling electricity to others is a separate question outside this ticket. |
| Meter type stated on the document | Not required | No source demands it. Naming the meter source (charge point meter) shows that the "separate meter" condition is met. |
| Unalterable, direct derivation from charging data | **Yes** | LfSt-BY no. 2.1. Editable spreadsheets and employee self-statements are rejected. |
| Attribution of each charging event to the vehicle | **Yes, in substance** when more than one vehicle can use the charge point | LfSt-BY no. 2.2. No form is prescribed; app-based attribution is accepted. |
| Licence plate | Not required by any source | A practical way to show the attribution above. |
| Date and time | Not explicitly required | Needed in effect: reimbursement is tied to the calendar year (Rn. 30), and dynamic tariffs need monthly averages (Rn. 28). |
| Location | Not required | Useful to distinguish home charging from third-party charging, which have different price bases. |
| Start and end meter readings | Not required | LfSt-BY speaks of quantity from charging data; readings support the "direct and unalterable" criterion. |

For third-party charging (Rn. 31) no content is prescribed at all beyond "Belege" proving actual costs.

## 4. Issuer and VAT

### Does the issuer matter?

Yes, because it decides which rule applies:

- **Issuer is a third party who charges the user money**: Rn. 31. The document must prove the actual cost the user bore. The natural proof is the Operator's Invoice (or a paid receipt). A Charging Receipt for an invoiced Customer is then a supplementary, reimbursement-friendly view of costs already invoiced.
- **Issuer is the user's own household** (the Operator runs the home charge point and pays the household electricity bill): Rn. 27 to 30. The document is quantity evidence from the charge point's meter. The price comes from the household's supplier contract or the Strompreispauschale. A price the household sets for itself is not an accepted cost basis.
- The **Eigenbeleg prohibition** (Rn. 28; LfSt-BY no. 2.1) targets statements the employee makes up: a self-declared price or a self-declared quantity. Wallbox logs and app exports are expressly accepted. Whether a document produced by billing software that the employee's own household operates counts as accepted charging data or as an Eigenbeleg is **not addressed by any source [unverified]**. Showing raw meter data per Transaction and keeping issued documents immutable works in favour of acceptance.
- If nobody charged the user and the user's household did not pay for the electricity, the user bore no cost, and there is nothing to reimburse as Auslagenersatz (Rn. 26 covers costs "vom Arbeitnehmer selbst getragen").

### May or must it show VAT?

- No income-tax source requires VAT on the evidence. Reimbursement is of the costs the employee bore, which for a consumer is the gross amount.
- An invoice is "jedes Dokument, mit dem über eine Lieferung oder sonstige Leistung abgerechnet wird, gleichgültig, wie dieses Dokument im Geschäftsverkehr bezeichnet wird" (§ 14 Abs. 1 UStG; UStAE 14.1 Abs. 1). Calling a document "Charging Receipt" does not stop it from being an invoice if it bills a supply.
- If several invoices with separately shown VAT exist for the same supply and are not marked as duplicate or copy, the supplier owes the separately shown VAT again (UStAE 14c.1 Abs. 4 Satz 5, citing BFH XI R 54/93). So a Charging Receipt issued **in addition to an Invoice** must not show VAT separately. Showing only the total price including VAT in one amount does not trigger this for non-taxable supplies (UStAE 14c.1 Abs. 4 Satz 2).
- Whoever shows VAT separately without being entitled to owes it (§ 14c Abs. 2 UStG). That covers a Kleinunternehmer Operator and a household Operator who makes no supply at all.
- Conclusion for the spec: a Charging Receipt **must not** show a separate VAT amount or rate; it **may** show gross amounts. If the Customer was invoiced, a reference to the Invoice number is the clean link to the document that carries the VAT.
- Charging electricity is a supply of goods (UStAE, list of supplies in Abschnitt 3.5 Abs. 2 Nr. 8 with reference to 3.10 Abs. 6 Nr. 19; section number 3.5 inferred from context).
- **Employer's input VAT**: deducting input VAT needs an invoice, which normally names the recipient (§ 14 Abs. 4 Nr. 1 UStG); invoices up to 250 EUR gross need no recipient (§ 33 UStDV). Whether the employer can deduct input VAT from an Operator's Invoice addressed to the employee was not researched and belongs to the Invoice requirements (issue #3). **[unverified]**
- **VAT on the reimbursement itself** in the home case: Haufe states the reimbursement is not subject to VAT for lack of an exchange of supplies; EbnerStolz argues it can be a taxable supply of electricity when the employee is a VAT entrepreneur (for example a photovoltaic operator who waived Kleinunternehmer status). No BMF statement was found. **[secondary, conflicting]**

## 5. Practice beyond the statutory minimum

All **[secondary]** unless a primary source is named.

- Employers need new processes for capturing quantity, price and base fee and for storing the proofs (meter data, supplier bills); employees are expected to submit meter data regularly, often monthly, although monthly settlement is not a tax requirement (BStBK p. 2; LfSt-BY no. 3.1).
- The price proof in the actual-cost method is the employee's supplier contract or bill, which employers must see; BStBK criticises this as an intrusion into privacy (BStBK p. 3). Many employers therefore prefer the Strompreispauschale, where only kWh must be proven (KPMG).
- Without proof of the charged quantity, neither reimbursement nor offsetting against the taxable benefit is possible; obligations should be agreed in writing (Haufe, editorial note of 13 February 2026).
- Tax-free Auslagenersatz under § 3 Nr. 50 must be recorded in the payroll account at each payroll run: § 4 Abs. 2 Nr. 4 LStDV exempts only benefits under § 3 Nr. 37, 45, 46 and 51 from recording (LStDV; LfSt-BY no. 3.1). The employer therefore keeps the Charging Receipt as a payroll voucher, and it must stay readable and unchanged for the employer's retention period.
- An employee who claims self-borne electricity costs in their own tax return must show the amount borne and the tax-free reimbursement received (LfSt-BY no. 4.3). A per-period total of kWh and costs helps there.
- Typical content employers ask for, derived from the points above rather than from one checklist: employee name, vehicle (licence plate), period, per-event date and kWh, total kWh, price basis used and total amount, issuer, and for third-party charging proof that the amount was actually paid. No authoritative checklist was found. **[unverified as a list]**

## Consequences for the Charging Receipt (input to issue #10)

Derived from the findings; decisions belong to issue #10.

1. Minimum content per Transaction: date and time (start and end), charge point or location, metered kWh, and the vehicle or the Authorization used, so each event is attributable to one vehicle.
2. Per document: issuer (Operator), recipient (user), optional licence plate, period, total kWh, a statement that quantities come from the charge point's meter, and totals per calendar month (needed for dynamic tariffs and year boundaries).
3. Price basis must be explicit, one of: amount actually charged by the Operator (with Invoice reference if invoiced); the household's own tariff as entered from the supplier contract (price per kWh and base-fee share); the Strompreispauschale for the year (value per year is configuration: 34 ct for 2026); or **quantity only**, leaving pricing to the employer.
4. The Strompreispauschale value is jurisdiction data that changes every calendar year and must not be hard-coded.
5. No separate VAT amount or rate on the document; gross amounts only; a line stating that the document is not an invoice.
6. Issued documents must be immutable and reproducible, to meet the "unmittelbar und unveränderlich" criterion.
7. A document must not mix calendar years without per-year subtotals, because the price method is fixed per calendar year.

## Not verified

- **Strompreispauschale 2027 = 32 ct/kWh**: only from a vendor blog. The Destatis band value for the first half of 2026 (5,000 to under 15,000 kWh) could not be retrieved (the table needs a login for automated access); check table 61243-0001 before configuring the value.
- **LfSt-BY**: read from a publisher's reproduction, not from an official Bavarian site. It binds Bavarian tax offices only; whether other states apply identical answers was not checked, though the wording suggests a coordinated question list.
- **Lohnsteuer-Richtlinien (R 3.50 LStR)** and the official Lohnsteuer-Handbuch 2026 were not read; the handbook page returned an error. BMF-2025 is the more specific and newer source.
- **The four exact monthly flat-rate amounts** of the 2020 letter were not re-read; only the 15 to 70 EUR range is cited (BStBK).
- **Whether a household-operated billing system's output is acceptable charging data or an Eigenbeleg**: no source.
- **Whether the Strompreispauschale may be applied to electricity bought from a small third-party Operator** (for example a landlord's charge point at the user's home): the wording says no; no source discusses it.
- **Employer's input VAT deduction** from documents addressed to the employee, and **VAT on the reimbursement** in the home case: not resolved; secondary sources conflict.
- **DATEV-specific** requirements: no accessible source.
- No search of court decisions was made.
