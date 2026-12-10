# German legal requirements for Invoices for charging

Research for ticket #3 of the wayfinder map (#1). Legal position as of **2026-12-10**.

> **Not legal or tax advice.** This is fact-finding for a software spec, done from published primary sources by a non-lawyer. The Operator's tax advisor must confirm anything that drives a real filing or a real Invoice. Section 9 lists what could not be verified and where practice is open.

## How to read this

- Every claim cites the paragraph or document that owns it. Source keys (e.g. `[UStG]`, `[UStAE]`, `[GoBD]`) resolve in section 10.
- **Statute** (UStG, UStDV, AO, MessEG, PAngV, AFIR) binds everyone. **BMF letters, the UStAE and the GoBD** are administrative instructions: they bind the tax offices, not the courts, but they are what an auditor applies. **REA / AGME documents** are the calibration authorities' published reading of metrology law.
- "→ System" lines state what the finding forces on the billing extension. They are consequences drawn by the researcher, not quotations.
- Vocabulary follows the map: Operator, Customer, Invoice, Charging Receipt, Transaction, Authorization.

## Short answer

1. A regular-VAT Invoice needs the ten items of § 14 Abs. 4 UStG. An Invoice of at most 250 EUR gross may carry four items only (§ 33 UStDV). A Kleinunternehmer Invoice carries a reduced list without any tax amount, plus a notice that the Kleinunternehmer exemption applies (§ 34a UStDV).
2. The Invoice number must be unique and come from one or more series. Gaplessness is expressly **not** required by the tax administration; several number ranges are allowed if each Invoice is clearly attributable to its range.
3. An issued Invoice is never edited. It is corrected by a separate document that refers specifically and unambiguously to the original, or by cancellation plus a new Invoice. Only the issuer can correct.
4. GoBD: issued documents and the data they were generated from must be kept unalterable, traceable and machine-evaluable. Invoices: 8 years. Books, records and procedure documentation: 10 years. Other business letters: 6 years.
5. E-Rechnung is mandatory only between domestic businesses. Sending becomes mandatory for this Operator from 2028-01-01 at the latest (2027-01-01 if prior-year turnover exceeds 800,000 EUR). Invoices to private persons, Invoices of at most 250 EUR and all Kleinunternehmer Invoices are permanently exempt. XRechnung and ZUGFeRD (from 2.0.1, not profiles MINIMUM and BASIC-WL) qualify.
6. kWh-based billing falls under the Mess- und Eichgesetz whether or not the charge point is public. The Invoice must let the Customer verify the measured values in a simple manner. The PAngV and AFIR regulate price display before charging, not Invoice content.
7. No rule requires German. English or bilingual Invoices are permissible; the tax office may demand a translation.

---

## 1. Mandatory content

### 1.1 Is there a duty to issue an Invoice at all?

- The Operator is always *entitled* to issue an Invoice (§ 14 Abs. 2 Satz 1 `[UStG]`).
- A *duty* to issue within six months exists only for supplies to another business for its business, to a legal person that is not a business, and for property-related work (§ 14 Abs. 2 Satz 2 Nr. 1–3 `[UStG]`). Charging a private person's car triggers no VAT-law duty to invoice.
- "Invoice" is any document that bills a supply, whatever it is called (§ 14 Abs. 1 Satz 1 `[UStG]`). The name on the document does not decide its legal nature. This matters for the Charging Receipt; see section 8, question 1.

### 1.2 VAT classification of charging

- Charging an electric vehicle is a **supply of goods** (electricity), also when bundled with access to the charge point, technical support and IT applications (`[UStAE]` 3.5 Abs. 2 Nr. 8 and 3.10 Abs. 6 Nr. 19, citing CJEU 20.04.2023, C-282/22).
- Standard rate 19 % (§ 12 Abs. 1 `[UStG]`).

### 1.3 Full Invoice, regular VAT (§ 14 Abs. 4 Satz 1 `[UStG]`)

| Nr. | Required item | Note for charging |
|---|---|---|
| 1 | Full name and full address of Operator and Customer | Sufficient if both can be identified unambiguously from the designations used (§ 31 Abs. 2 `[UStDV]`) |
| 2 | Operator's Steuernummer or USt-IdNr. | One of the two |
| 3 | Issue date | |
| 4 | Sequential number, one or more series, assigned once | See section 2 |
| 5 | Quantity and type of goods | kWh and a description such as electricity for vehicle charging |
| 6 | Time of supply | The calendar month suffices (§ 31 Abs. 4 `[UStDV]`), which fits monthly Invoices |
| 7 | Net amount (Entgelt) broken down by tax rate and exemption; any pre-agreed reduction not yet included | |
| 8 | Tax rate and tax amount, or a note that an exemption applies | Tax amount exact to the cent, rounded half-up (`[UStAE]` 14.5 Abs. 20) |
| 9 | Notice of the recipient's retention duty | Only for property-related work; not relevant |
| 10 | The word "Gutschrift" | Only for self-billing; not relevant, and see 3.4 |

- An Invoice may consist of several documents if one of them states net amount and tax in total and names the others (§ 31 Abs. 1 `[UStDV]`).
- Abbreviations and codes are allowed for Nr. 1 and Nr. 5 if their meaning is fixed in the Invoice or in documents both parties hold (§ 31 Abs. 3 `[UStDV]`).

### 1.4 Small-amount Invoice (§ 33 `[UStDV]`)

An Invoice whose **total (gross) amount does not exceed 250 EUR** needs at least:

1. Operator's full name and address,
2. issue date,
3. quantity and type of goods,
4. consideration and tax **in one sum** plus the tax rate, or a note that an exemption applies.

No Customer name, no tax number, no Invoice number, no separate tax amount is required (`[UStAE]` 14.6 Abs. 1; 14.5 Abs. 14 for the number). Such an Invoice may always be sent as a non-structured Invoice, even where E-Rechnung would otherwise be mandatory (§ 33 Satz 4 `[UStDV]`).

→ System: do not build on the reduced content. The Customer is always known, so a full Invoice costs nothing and is always valid. The 250 EUR threshold matters only for the E-Rechnung exemption (section 5).

### 1.5 Kleinunternehmer (§ 19 `[UStG]`, § 34a `[UStDV]`)

- Since 2025 the Kleinunternehmer's supplies are **tax-exempt**: total turnover at most 25,000 EUR in the previous calendar year and not above 100,000 EUR in the current one (§ 19 Abs. 1 Satz 1 `[UStG]`). The Operator can waive the regime; a waiver binds for five years (§ 19 Abs. 3 `[UStG]`).
- Mandatory content (§ 34a Satz 1 `[UStDV]`):
  1. full name and address of Operator and Customer,
  2. Steuernummer, USt-IdNr. or Kleinunternehmer-Identifikationsnummer,
  3. issue date,
  4. quantity and type of goods,
  5. the consideration **in one sum with a notice that the Kleinunternehmer exemption applies (§ 19 UStG)**,
  6. "Gutschrift" for self-billing (not relevant).
- The notice has no prescribed wording. A colloquial form suffices if it identifies the Kleinunternehmer exemption unambiguously (`[UStAE]` 14.7a Abs. 1 Satz 4). Even a small-amount Invoice of a Kleinunternehmer needs the notice (`[UStAE]` 14.7a Abs. 2).
- An Invoice number and the time of supply are **not** on the § 34a list; the administration confirms that no sequential number is needed (`[UStAE]` 14.5 Abs. 14).
- **No tax amount and no tax rate may appear.** Tax shown on a Kleinunternehmer Invoice is owed under § 14c Abs. 1 `[UStG]` (`[UStAE]` 14c.1 Abs. 2). The administration does not apply this where the Invoice went to an end consumer (`[UStAE]` 14c.1 Abs. 1a, following CJEU C-378/21); the Operator bears the burden of showing that, so the system must not rely on it.
- A Kleinunternehmer Invoice may always be sent as a non-structured Invoice (§ 34a Satz 4 `[UStDV]`).

→ System:
- The tax regime is an Operator setting **with an effective date**, because the 100,000 EUR limit can end the exemption during a year and a waiver or a return to the regime changes it at a year boundary. The regime that applied on the date of supply must be stored with each Invoice.
- In Kleinunternehmer mode the Invoice template has no tax column, no tax rate and no net/gross split; it prints the notice.
- Number and time of supply should be printed in both modes anyway: other rules need the number (sections 2 and 4), and the Customer needs the time to verify measured values (section 6).

---

## 2. Invoice numbering

- Statute: "eine fortlaufende Nummer mit einer oder mehreren Zahlenreihen, die zur Identifizierung der Rechnung vom Rechnungsaussteller einmalig vergeben wird" (§ 14 Abs. 4 Satz 1 Nr. 4 `[UStG]`).
- Purpose: to ensure the Invoice is unique. Number and letter series and combinations are allowed. **"Eine lückenlose Abfolge der ausgestellten Rechnungsnummern ist nicht zwingend."** (`[UStAE]` 14.5 Abs. 10).
- **Several number ranges** are at the issuer's discretion, for example by period (months, weeks, days), location or organisational unit. The ranges need not be gapless either. It must be ensured that each Invoice can be attributed easily and unambiguously to its range and that the number is unique (`[UStAE]` 14.5 Abs. 11).
- A correction document does not need a number of its own for VAT purposes; it must name the original Invoice's number (`[UStAE]` 14.11 Abs. 1 Satz 5).
- The GoBD treat sequential numbering of outgoing Invoices as an organisational safeguard that nothing is lost before recording (`[GoBD]` Rz. 50) and allow automatic assignment of a unique document number for electronic documents (`[GoBD]` Rz. 69).

→ System:
- Uniqueness is the hard rule; enforce it in the database.
- Gaps are legal but invite questions in an audit, because completeness of records is an auditor's concern (`[GoBD]` Rz. 50; § 146 Abs. 1 `[AO]`). Assign the number at the moment of issuing, not when a draft is created, so that discarded drafts leave no gaps. Where a gap still arises, the reason should be recoverable from the audit log.
- Separate ranges per document type (Invoice, correction or cancellation document, Charging Receipt) and per year are permissible; a prefix makes the range recognisable.
- A number is never reused, including after cancellation.

---

## 3. Correction and cancellation

### 3.1 What the law provides

- An Invoice can be corrected if mandatory items are missing or items are incorrect. Only the missing or incorrect items need to be transmitted, **by a document that refers specifically and unambiguously to the Invoice**, and that document must meet the same form and content requirements as § 14 UStG (§ 31 Abs. 5 `[UStDV]`).
- The reference is regularly satisfied by stating the original Invoice number. Return of the original is not required (`[UStAE]` 14.11 Abs. 1).
- **Only the issuer** can correct. The recipient cannot alter an Invoice with legal effect (`[UStAE]` 14.11 Abs. 2).
- Cancelling an Invoice and issuing a replacing Invoice is a recognised form of correction (`[UStAE]` 15.2a Abs. 7, citing BFH 22.01.2020, XI R 10/17).
- A correction is not a retroactive event for assessment and interest purposes (§ 14 Abs. 4 Satz 4 `[UStG]`).

### 3.2 When a correction document is needed and when not

- A mere change of the taxable amount under § 17 UStG needs **no** Invoice correction. Examples given: cash discounts, reductions after a complaint that do not affect the billed supply, reversal of a supply (`[UStAE]` 14.11 Abs. 4 Sätze 1–2).
- A change in the **scope or content of the supply** does require a correction, at least of the description (`[UStAE]` 14.11 Abs. 4 Satz 3). A wrong kWh quantity on an Invoice is such a case.

### 3.3 Tax shown wrongly

- Tax shown too high is owed until the Invoice is corrected towards the recipient (§ 14c Abs. 1 `[UStG]`). Tax shown without entitlement is owed and can be corrected only once the risk to tax revenue is removed, on written application to the tax office (§ 14c Abs. 2 `[UStG]`).

### 3.4 The word "Gutschrift"

- In VAT law "Gutschrift" means self-billing by the recipient and is a mandatory label there (§ 14 Abs. 2 Satz 5, Abs. 4 Satz 1 Nr. 10 `[UStG]`). The cancellation or correction of an Invoice, colloquially also called Gutschrift, is not a Gutschrift in that sense (`[UStAE]` 14.3 Abs. 2 Satz 5).

→ System: name these documents "Stornorechnung" / "Rechnungskorrektur" (English: cancellation invoice / invoice correction), never "Gutschrift" or "credit note" rendered as "Gutschrift".

### 3.5 E-Rechnung

- Where E-Rechnung is mandatory, the correction must itself be an E-Rechnung using the invoice type for corrections (`[UStAE]` 14.11 Abs. 1 Sätze 7–9; `[BMF-2026]` Rn. 20).
- Which invoice type represents which correction practice is not yet technically fixed. Any workable form is accepted for now, provided original plus corrections together show the final details clearly and unambiguously (`[BMF-2026]` Rn. 20–21).

### 3.6 What may never be changed after issuing

- A record must not be altered so that its original content can no longer be determined, nor in a way that leaves open whether the alteration was original or later (§ 146 Abs. 4 `[AO]`; `[GoBD]` Rz. 58).
- Changes and deletions must be logged so that this holds; the same applies to electronic documents subject to retention (`[GoBD]` Rz. 59). Later changes must leave both the original content and the fact of the change visible; the change history itself must not be alterable (`[GoBD]` Rz. 111).
- Faulty entries are changed by cancellation or new entries, so there is no need for any other subsequent alteration (`[GoBD]` Rz. 93). Correction and cancellation entries must be traceable to the original entry (`[GoBD]` Rz. 64).
- Integrity of content must be guaranteed for the whole retention period (§ 14 Abs. 3, § 14b Abs. 1 Satz 2 `[UStG]`).

→ System:
- An issued document (PDF bytes, structured data, number, issue date) is immutable. There is no "edit issued Invoice" operation and no delete.
- Lifecycle: draft (freely editable, no number) → issued (frozen) → optionally cancelled or corrected by a **new, linked document** with its own number and a reference to the original number.
- Every correction or cancellation document stores the link to the original, and the original shows that it was corrected.
- The manual review step the map plans belongs before issuing; after issuing, only the correction path exists.

---

## 4. GoBD: immutability, traceability, retention

### 4.1 Does it apply to this system?

- The GoBD cover the main system and all upstream and ancillary systems that create, process or store tax-relevant data, including invoicing systems (`[GoBD]` Rz. 20, section 1.11). The billing extension is such a system.
- The ordering rules also apply to records kept voluntarily (§ 146 Abs. 6 `[AO]`).

### 4.2 Immutability

- Rule: section 3.6 above.
- Immutability can be achieved by hardware, software (locks, finalisation, deletion flags, automatic logging, historisation, versioning) or organisational means (access concepts). **Plain storage in a file system regularly does not satisfy it** without additional measures (`[GoBD]` Rz. 110).
- **Master data must be historised.** If master data change, the meaning of existing transaction data must be preserved; where necessary master-data changes must be prevented or master data kept with validity periods (`[GoBD]` Rz. 111). The GoBD give the exact failure case: an invoicing system that re-renders old Invoices from current master data after a Customer was renamed and the tax rate changed can no longer reproduce what was sent (`[GoBD]` Beispiel 4 to Rz. 59).
- Changes to generation and control data of program-generated records, including settings and parameters, must be recorded as well (`[GoBD]` Rz. 111).

### 4.3 Traceability

- Each business transaction must be traceable without gaps from the document to the tax return and back (progressive and retrograde audit) for the whole retention period (`[GoBD]` Rz. 32–33).
- Besides the transaction data, all table data needed for processing (master data, settings, changed parameters), their history and the programs must be stored (`[GoBD]` Rz. 89).
- An internal control system is expected: access control, separation of functions, input and processing checks, protection against falsification (`[GoBD]` Rz. 100).
- A procedure documentation (Verfahrensdokumentation) must describe content, structure, flow and results of the IT procedure and match the versions actually in use (`[GoBD]` Rz. 151–154). Missing documentation is not by itself a material defect if traceability is unaffected (`[GoBD]` Rz. 155).

### 4.4 What must be kept, in which form

- Data created in the system, including "generated data records for creating outgoing invoices", must be kept in the **original format** (`[GoBD]` Rz. 132). Documents created in the system, including outgoing Invoices, must be kept in the original format (`[GoBD]` Rz. 133).
- Electronic data created or received must be kept electronically and unalterably, and must not be deleted before the retention period ends (`[GoBD]` Rz. 119). Where an invoicing system generated the documents, the electronic data remain subject to retention even if paper copies exist (`[GoBD]` Rz. 120).
- An invoicing program need not store an image copy (PDF) of each outgoing Invoice **if** an identical copy can be produced on demand at any time. Conditions: master data are historised, terms and conditions are historised, the original layout is stored and historised, and the invoicing data are kept machine-evaluable and unalterable (`[GoBD]` Rz. 76).
- For an E-Rechnung it suffices to keep the structured part; the human-readable part must be kept only if it contains additional or deviating tax-relevant information (`[GoBD]` Rz. 119, 131; `[UStAE]` 14b.1 Abs. 1 Satz 4).

→ System: keep **both** the exact PDF bytes as sent and the structured data they were rendered from, each frozen at issue. The Rz. 76 route (re-render on demand) is legal but makes template, logo and master-data history part of the compliance surface; storing the bytes is simpler and safer. Snapshot Operator and Customer master data, prices and the tax regime into the issued document instead of referencing live records.

### 4.5 Retention periods

| What | Period | Source |
|---|---|---|
| Copy of every issued Invoice (and received ones) | **8 years** | § 14b Abs. 1 Satz 1 `[UStG]`; § 147 Abs. 1 Nr. 4, Abs. 3 `[AO]` |
| Books and records, and the work instructions and organisational documents needed to understand them (includes procedure documentation) | **10 years** | § 147 Abs. 1 Nr. 1, Abs. 3 `[AO]` |
| Sent and received business letters; other documents relevant for taxation | **6 years** | § 147 Abs. 1 Nr. 2, 3, 5, Abs. 3 `[AO]` |

- The period starts at the end of the calendar year in which the Invoice was issued or the document came into being (§ 14b Abs. 1 Satz 3 `[UStG]`; § 147 Abs. 4 `[AO]`).
- It does **not end** as long as the documents matter for taxes whose assessment period is still open (§ 147 Abs. 3 Satz 5 `[AO]`).
- The 8-year period (formerly 10) applies to all Invoices whose period had not expired on 2024-12-31 (§ 27 Abs. 40 `[UStG]`).
- Commercial law mirrors this where it applies: 10 / 8 / 6 years (§ 257 Abs. 4 `[HGB]`).
- Location: in Germany; electronic records may be kept elsewhere in the EU if full data access is ensured; a third country needs the tax office's approval (§ 146 Abs. 2, 2a, 2b `[AO]`; § 14b Abs. 2 `[UStG]`).

→ System:
- Retention must be configurable per document class and must block deletion; a simple "delete Customer" cannot remove issued documents or the data behind them.
- Which class the underlying Transaction and meter data fall into (records, 10 years, or other documents, 6 years) is not settled by the sources read. Treat them as 10 years until the tax advisor says otherwise (section 9).
- Self-hosting in Germany or the EU satisfies the location rule; backups in a third-country cloud would not without approval.

### 4.6 Data access in an audit

- In an external audit the tax office may inspect the data in the system, demand machine evaluation, or demand transfer in a machine-evaluable format (§ 147 Abs. 6 `[AO]`; `[GoBD]` section 11).
- The data must be available, readable without delay and machine-evaluable for the whole period (§ 147 Abs. 2 Nr. 2 `[AO]`).

→ System: a complete, documented, machine-readable export of issued documents and their underlying data is a legal need, not only a convenience for the tax advisor. This feeds the map's open item on bookkeeping exports.

---

## 5. E-Rechnung

### 5.1 Definition and duty

- An E-Rechnung is an Invoice issued, transmitted and received in a structured electronic format that allows electronic processing. Everything else, including a plain PDF and paper, is a "sonstige Rechnung" (§ 14 Abs. 1 Sätze 3–4 `[UStG]`).
- The duty to issue an E-Rechnung covers supplies **to another business for its business where both parties are established in Germany** (§ 14 Abs. 2 Satz 2 Nr. 1 `[UStG]`).
- Outside that duty, sending any electronic Invoice (including a PDF by email) needs the recipient's consent (§ 14 Abs. 1 Satz 5 `[UStG]`). Consent needs no form and can be implied, for example by accepting without objection or through terms and conditions (`[UStAE]` 14.1 Abs. 7).

### 5.2 Transition dates (§ 27 Abs. 38 `[UStG]`)

| Period of supply | Rule for *issuing* |
|---|---|
| since 2025-01-01 | Every domestic business must be able to **receive** an E-Rechnung, Kleinunternehmer included; an ordinary email inbox suffices (`[UStAE]` 14.1 Abs. 5) |
| 2025-01-01 to 2026-12-31 | Paper, or with consent any electronic format, still allowed for everyone (Nr. 1) |
| 2027-01-01 to 2027-12-31 | Same relief only if the issuer's total turnover in the previous calendar year was at most **800,000 EUR** (Nr. 2) |
| from 2028-01-01 | E-Rechnung mandatory for all domestic B2B supplies |

As of today (2026-12-10) the statute text is unchanged and the BMF letter of 2026-10-15 still refers to transition rules running to 2027-12-31 (`[BMF-2026]`, Anwendungsregelung).

### 5.3 Permanent exceptions

- **Private persons**: no duty at all. An E-Rechnung may be used for them only with consent (`[UStAE]` 14.1 Abs. 6 Satz 5).
- **Invoices of at most 250 EUR**: may always be a sonstige Rechnung (§ 33 Satz 4 `[UStDV]`; `[UStAE]` 14.1 Abs. 6 Satz 4).
- **Kleinunternehmer**: their Invoices may always be a sonstige Rechnung (§ 34a Satz 4 `[UStDV]`; `[UStAE]` 14.7a Abs. 3). A Kleinunternehmer therefore never has to *issue* an E-Rechnung, but must be able to receive one.
- Legal persons that are not businesses: paper or, with consent, electronic; other rules for public bodies may apply (`[UStAE]` 14.1 Abs. 8).

### 5.4 Qualifying formats

- Format must comply with EN 16931 and the syntax list of Directive 2014/55/EU, or be agreed between the parties and allow complete extraction into such a format (§ 14 Abs. 1 Satz 6 `[UStG]`).
- **XRechnung** complies (`[UStAE]` 14.1 Abs. 13). Current: XRechnung 3.0.x, in force since 2024-02-01 and at least until 2027-07-31; a 4.0 pre-version was published 2026-09-15 with the final version expected in spring 2027 (`[KoSIT]`).
- **ZUGFeRD from version 2.0.1, except profiles MINIMUM and BASIC-WL**, complies. It is a hybrid: a PDF with the structured XML embedded in one file (`[UStAE]` 14.1 Abs. 14). FeRD's current information package is for ZUGFeRD 2.6, dated 2026-12-02 (`[FeRD]`).
- A plain PDF is not an E-Rechnung.
- In a hybrid Invoice the structured part is the Invoice; it must contain the mandatory items, and the tax number or USt-IdNr. must be in the structured part (`[UStAE]` 14.5 Abs. 9 Satz 6, Abs. 15). Supplementary details may go into an embedded attachment (`[UStAE]` 14.5 Abs. 15).
- KoSIT and FeRD publish a mapping table from VAT mandatory items to EN 16931 fields; the tax administration recommends using it (`[BMF-2026]` Rn. 8–9).

### 5.5 Points that matter for a mixed Customer base

- **Knowing who is a business.** A breach of the E-Rechnung duty is not objected to as long as the issuer did not know and could not have known with due care that the supply went to a business for its business. Use of a USt-IdNr. is an indication (`[UStAE]` 14.1 Abs. 6 Sätze 1–2). In mass business with ongoing relationships and mixed customers, clarifying this at the start or on change of the contract is enough; no periodic re-asking (`[BMF-2026]` Rn. 5–6).
- **Gross prices.** EN 16931 calculates from net amounts, which can produce rounding differences where prices are fixed gross. For XRechnung and ZUGFeRD no gross-price format exists yet. Until 2027-12-31 it is accepted that the structured part of a gross-price Invoice carries only totals per tax rate, with the line items in an embedded human-readable attachment that the structured part references (`[BMF-2026]` Rn. 17–19).
- **No fine.** Issuing a sonstige Rechnung where an E-Rechnung was due is not an administrative offence under § 26a Abs. 2 Nr. 1 UStG (`[BMF-2026]` Rn. 28). The document is then still not a proper Invoice for the business Customer, who can demand a correct one (`[UStAE]` 14.11 Abs. 3), and it can later be corrected by issuing an E-Rechnung (`[UStAE]` 15.2a Abs. 7).

### 5.6 Is this Operator affected?

- **Kleinunternehmer mode:** never obliged to issue an E-Rechnung. PDF Invoices remain sufficient for all Customers.
- **Regular VAT, private Customers:** never obliged. PDF with (implied) consent.
- **Regular VAT, business Customers:** PDF remains allowed for supplies until 2027-12-31 (assuming turnover at most 800,000 EUR). From 2028-01-01 an E-Rechnung is required for every Invoice above 250 EUR gross. A monthly charging Invoice to a business with a company car can easily exceed 250 EUR, so the case is real.
- Receiving E-Rechnungen (from the Operator's own suppliers) has been mandatory since 2025 but concerns the Operator's bookkeeping, not this system.

→ System:
- The Customer record needs a flag "acts as a business" captured at onboarding, plus the optional USt-IdNr.
- ZUGFeRD (profile EN 16931 or higher) fits the map's "PDF Invoice" goal: the same file is the PDF the Customer reads and the E-Rechnung the law wants. Whether v1 must already produce it depends on when v1 ships relative to 2028-01-01 and on the tax-regime setting; it must at least not be designed out.
- Correction documents for business Customers must follow the same format.
- The price model (net-based or gross-based) interacts with EN 16931 rounding; see section 8, question 3.

---

## 6. Charging-specific rules

### 6.1 Mess- und Eichrecht

**Scope**

- The MessEG and MessEV apply to measuring instruments used in commercial dealings that determine, among others, quantities in the supply of electricity (§ 1 `[MessEV]`; § 3 `[MessEG]`, definitions of Messgerät and of using instruments and measured values).
- Calibration law is engaged **whenever charging costs are calculated from the electrical energy transferred**; whether the charge point is publicly accessible is irrelevant (`[AGME]`, both pages).

**Duties**

- Only compliant instruments may be used, within their intended conditions, and not after the calibration validity has expired (§ 31 Abs. 1, Abs. 2 Nr. 3, § 37 Abs. 1 `[MessEG]`).
- Measured values may be stated or used in commercial dealings only if determined by a properly used measuring instrument and traceable to its result (§ 33 Abs. 1 `[MessEG]`).
- Whoever uses measured values must make sure, within their means, that the instrument is compliant (§ 33 Abs. 2 `[MessEG]`).
- **Invoice rule:** whoever uses measured values must ensure "dass Rechnungen, soweit sie auf Messwerten beruhen, von demjenigen, für den die Rechnungen bestimmt sind, in einfacher Weise zur Überprüfung angegebener Messwerte nachvollzogen werden können", and must provide suitable aids for this where necessary (§ 33 Abs. 3 `[MessEG]`).
- Breaches are administrative offences, including using a non-compliant instrument, stating a value contrary to § 33 Abs. 1 and failing to make an Invoice verifiable; fines up to 20,000 EUR, in listed cases up to 50,000 EUR (§ 60 Abs. 1, 2 `[MessEG]`).

**What kind of meter**

- For billing individual charging sessions to changing users, the calibration authorities require permanent recording of the measurement result and of the data identifying the transaction, with proof available on request (MessEV Anlage 2 Nr. 10, as applied by `[AGME]` page 2). The REA's instrument category 6.8 "Messgeräte und Zusatzeinrichtungen im Anwendungsbereich E-Mobilität" meets this; simpler compliant solutions are conceivable (`[AGME]` page 2).
- A plain MID meter suffices, in the authorities' view, only in the narrow case of one contract partner drawing energy through a permanently connected meter that measures nothing but the vehicle (the employee-at-home reimbursement case), and with a constant kWh price over a long period (`[AGME]` page 1).
- Energy for a session may only be computed as the **difference of readings from the same instrument** (`[AGME]` page 1).

**What a document must show**

No statute lists the fields. § 33 Abs. 3 MessEG sets the goal (simple verifiability), and the REA document specifies the minimum data set that a compliant charging device records per session when the sale is not completed on the spot (`[REA-6A]` section 1.2.2):

- the measured value: start and end meter reading, or the difference,
- the unit,
- a timestamp,
- a unique ID of the charging device (EVSE ID or meter ID),
- an identification of the customer (contract ID, session ID, card UID or transaction ID),
- a cryptographic signature over the record,
- optionally tariff information.

→ System: for each Transaction billed by energy, the Invoice (or an annex that belongs to it) should show the charge point / meter identification, start and end time, start and end meter reading or at least the energy delivered in kWh, the Authorization used, and the price applied. That is the set the Customer needs to compare the Invoice with the device's own record. Where the charge point provides signed meter records, the system should store them unaltered and be able to hand them to the Customer, because they are the "suitable aid" of § 33 Abs. 3 Nr. 2 MessEG.

**Time-based price components**

- Clocks used for billing in e-mobility are themselves subject to requirements: error limit 1 % of the measured time span; time spans below the device's shortest supported span must not be billed (`[REA-6A]` section 3.1, "Uhren").

→ System: a per-minute or blocking fee is a measured value too. Prices not based on a measurement (a flat fee per Transaction, a monthly base fee) are outside this rule. Which components the Operator may use depends on the hardware, see section 8, question 4.

**Mixed AC/DC note**

- Where an older DC station measures on the AC side, customers must be told that conversion losses are part of the stated value (`[REA-6A]` section 3.2). Only relevant if the Operator runs such hardware.

### 6.2 Preisangabenverordnung

The PAngV regulates how prices are **offered and advertised to consumers**, not what an Invoice contains (§ 1 Abs. 1 `[PAngV]`).

- Prices must be total prices including VAT and other components (§ 3 Abs. 1, § 2 Nr. 3 `[PAngV]`).
- Whoever offers electricity to consumers must state the **Arbeitspreis per kilowatt-hour**, including VAT and excise duties (§ 14 Abs. 1, Abs. 4, § 2 Nr. 1 `[PAngV]`).
- Additional capacity-based or non-consumption prices must be stated in full right next to the kWh price (§ 14 Abs. 3 `[PAngV]`).
- At a **publicly accessible** charge point offering ad hoc charging, the kWh price must be shown at or near the charge point, by label, display or a registration-free mobile page (§ 14 Abs. 2 `[PAngV]`).
- Prices must be clear and true (§ 1 Abs. 3 `[PAngV]`).

→ System: prices communicated to private Customers are gross prices per kWh. The Invoice should show the agreed unit price in the same form the Customer was told, so both can be reconciled. In Kleinunternehmer mode gross and net coincide.

### 6.3 AFIR and Ladesäulenverordnung

- Regulation (EU) 2023/1804 applies since 2024-04-13 and addresses **publicly accessible** charge points: a point at a site accessible to the general public, regardless of private ground or access conditions (Art. 2 `[AFIR]`).
- Prices must be reasonable, easily and clearly comparable, transparent and non-discriminatory (Art. 5 Abs. 3 `[AFIR]`).
- At public points of 50 kW or more the ad hoc price is based on the price per kWh, optionally plus a per-minute occupancy fee; both shown at the station before charging starts. Below 50 kW the ad hoc price with all components must be clearly available at the station, in a fixed order starting with the price per kWh (Art. 5 Abs. 4 `[AFIR]`).
- Art. 5 contains payment and price-information duties; the passages read contain no rule on Invoice content.
- The German Ladesäulenverordnung was recast with effect from 2026 as an implementing regulation for the AFIR; it covers technical requirements and procedures for publicly accessible charge points and uses the same definition (§§ 1–3 `[LSV]`).

→ System: none of this prescribes Invoice content. It matters only if the Operator's charge points are publicly accessible, and then mainly for ad hoc charging, which the map's Customer-based billing does not cover.

### 6.4 Energy law

- Electricity drawn by charge points counts as final consumption (§ 3 `[EnWG]`, definition of Letztverbraucher). The researcher's inference, not verified against the billing provisions themselves: the EnWG's rules on the content of electricity bills address suppliers of final consumers and therefore do not govern the Operator's Invoice to a driver. See section 9.

---

## 7. Language

- Neither § 14 UStG nor §§ 31–34a UStDV prescribe a language for Invoices; no such provision was found in the texts read.
- EU law: Member States may, for control purposes, demand translations into their official language from certain taxable persons or in certain cases, but **may not impose a general obligation to translate invoices** (Art. 248a `[MwStSystRL]`).
- Records may be kept in any living language; if not German, the tax office can demand translations (§ 146 Abs. 3 `[AO]`). Documents submitted to a tax office in a foreign language may have to be translated without delay, in justified cases by a sworn translator (§ 87 Abs. 2 `[AO]`).
- The administration accepts other official-language terms for prescribed labels such as "Gutschrift" ("Self-billing") (`[UStAE]` 14.5 Abs. 24, Anlage 8).
- The Kleinunternehmer notice has no fixed wording (section 1.5), so an English notice that names the exemption unambiguously is covered by the same reasoning; citing "§ 19 UStG" in it removes doubt.

→ System:
- English-only and bilingual Invoices are both permissible.
- The Operator must be able to produce a German version on demand. A bilingual document avoids the question. If single-language documents are issued, the German rendering of an English Invoice is a *translation*, not a second Invoice: it must be marked as such and must not carry a separate tax statement that could count as a second Invoice (§ 14c `[UStG]`).
- The language of an issued document is part of its frozen state.

---

## 8. New questions for the design

1. **What is a Charging Receipt in VAT terms?** Any document that bills a supply is an Invoice, whatever it is called (§ 14 Abs. 1 Satz 1 `[UStG]`). If the Operator supplies the electricity and the Charging Receipt states amounts, it may legally be an Invoice; if it shows VAT separately next to an Invoice for the same supply, § 14c risk arises. If instead the Customer charges at their own meter and the document only evidences consumption for an employer's reimbursement, it is not the Operator's Invoice at all. The domain model must say who supplies whom in the Charging Receipt case, and whether the document may show tax.
2. **Tax regime with effective dates.** Kleinunternehmer status can end mid-year (100,000 EUR limit) or change at a year boundary. Is the setting a dated history, and which date decides: date of supply or issue date? What happens to a monthly Invoice spanning the switch?
3. **Net-based or gross-based pricing.** Consumer prices must be gross (PAngV); EN 16931 calculates from net; tax must be exact to the cent (`[UStAE]` 14.5 Abs. 20). Where is rounding done: per Transaction, per line, per Invoice?
4. **Permitted price components.** Energy and time components need compliant measurement; flat components do not. Which components does v1 offer, and does the system need to know per charge point whether its meter and clock are calibration-compliant?
5. **Signed meter data.** Does CitrineOS expose start/end meter readings and, where available, signed meter records per Transaction? This decides what the Invoice can show under § 33 Abs. 3 MessEG and belongs to the data-access research ticket.
6. **E-Rechnung in v1 or later.** Needed from 2028-01-01 for regular-VAT Operators with business Customers and Invoices above 250 EUR. Is ZUGFeRD part of v1, or only kept possible by the document model?
7. **Customer classification.** A "business customer" flag and optional USt-IdNr., captured at onboarding and historised, drive both the E-Rechnung duty and the duty to invoice within six months.
8. **Retention versus deletion.** 6/8/10-year retention with no expiry while assessments are open collides with data-protection deletion; the map already lists this. The finding adds that deletion must be blocked per document class, not per Customer.
9. **Jurisdiction seam.** The German rules found here vary along: mandatory field sets per tax regime, numbering policy, correction document types and naming, retention classes, e-invoice format and trigger conditions, measured-value disclosure. These are the candidates for the country-extensibility seam.
10. **Consent to electronic delivery.** Emailing a PDF needs the recipient's consent, which may be implied. Should the Customer record store it explicitly?

---

## 9. Not verified, or open in practice

- **Mid-year loss of Kleinunternehmer status.** The statute says the exemption applies if turnover "does not exceed" 100,000 EUR in the current year. The exact treatment of the transaction that crosses the limit was not read in the UStAE (section 19.1) and is stated here from the statutory wording only.
- **Gaps in number ranges.** That gaps are legal is verified (`[UStAE]` 14.5 Abs. 10–11). That auditors nevertheless question unexplained gaps is common professional experience, not a rule found in a primary source.
- **Retention class of Transaction and meter data.** Whether they are records (10 years) or other documents (6 years) was not settled. The eight-year class clearly covers the Invoices themselves.
- **Retention class and legal nature of the Charging Receipt.** Depends on question 1 in section 8.
- **REA document 6-A is dated 2017-03-16.** The AGME sheet of 2026-01-09 cites a consolidated REA edition of 2022-05-24 (BAnz AT 29.09.2022 B5), which was not read. The minimum data set may have been refined since.
- **Transparency software and signed data formats.** That public charging devices of category 6.8 let customers verify signed records with a transparency software is known from PTB type-examination practice and manufacturer documents surfaced in search; no PTB primary document on this was read. Whether the Operator's hardware belongs to that category is a hardware fact outside this research.
- **MessEV Anlage 2 Nr. 10** was taken from its quotation in `[REA-6A]` and `[AGME]`, not from the regulation's annex itself.
- **AFIR Art. 5** was read in the original 2023 Official Journal text. Search results show that a revision of the AFIR was under discussion in 2026; whether amendments are in force was not checked. Art. 5 Abs. 1 (payment means) was read only in part.
- **EnWG billing rules.** The conclusion that they do not govern the Operator's Invoice to a driver is an inference from the Letztverbraucher definition; §§ 40 ff. EnWG were not read.
- **Electricity tax.** Whether the Operator is a "Versorger" under the Stromsteuergesetz, and any Invoice consequences, were not researched.
- **Business-letter details.** Mandatory details on business letters depending on the Operator's legal form (HGB, GmbHG) were not researched; they would be Operator master data on the template.
- **Consumer and contract law.** Language of the contract, consumer information duties, payment terms and default interest were out of scope.
- **Data protection.** The interplay of retention with GDPR erasure was not researched (map item).
- **BMF FAQ on E-Rechnung** was not read; the statute and the three BMF letters as consolidated in the UStAE were used instead. The BMF letter of 2024-10-15 was read only through its consolidation in the UStAE and its citations in the later letters.
- **BStBl reference** for the BMF letter of 2026-10-15 is still shown as "S. XXX" in the consolidated UStAE.
- **Court practice.** No case law was researched beyond the decisions the administration itself cites.

---

## 10. Sources

All retrieved 2026-12-10.

| Key | Source |
|---|---|
| `[UStG]` | Umsatzsteuergesetz, §§ 12, 14, 14b, 14c, 19, 27 Abs. 38 and 40. https://www.gesetze-im-internet.de/ustg_1980/ |
| `[UStDV]` | Umsatzsteuer-Durchführungsverordnung, §§ 31, 32, 33, 34a. https://www.gesetze-im-internet.de/ustdv_1980/ |
| `[AO]` | Abgabenordnung, §§ 87, 146, 147. https://www.gesetze-im-internet.de/ao_1977/ |
| `[HGB]` | Handelsgesetzbuch, § 257. https://www.gesetze-im-internet.de/hgb/__257.html |
| `[UStAE]` | Umsatzsteuer-Anwendungserlass, consolidated version, Stand 13. November 2026: sections 3.5, 3.10, 14.1, 14.3, 14.5, 14.6, 14.7a, 14.11, 14b.1, 14c.1, 15.2a. https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/Umsatzsteuer-Anwendungserlass/Umsatzsteuer-Anwendungserlass-aktuell.html |
| `[BMF-2025]` | BMF-Schreiben of 15.10.2025, "Einführung der obligatorischen elektronischen Rechnung …", BStBl I S. 1806 (amends the UStAE; supplements the letter of 15.10.2024, BStBl I S. 1320). https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/Umsatzsteuer-Anwendungserlass/2025-10-15-einfuehrung-obligatorische-e-rechnung.html |
| `[BMF-2026]` | BMF-Schreiben of 15.10.2026, "… Ergänzende Regelungen", GZ III C 5 - S 7287-a/00019/021/017. https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/Umsatzsteuer-Anwendungserlass/2026-10-15-obligatorische-elektronische-rechnung.pdf?__blob=publicationFile |
| `[GoBD]` | BMF-Schreiben of 28.11.2019, BStBl I S. 1269, as amended 11.03.2024 (BStBl I S. 374) and 14.07.2025 (BStBl I S. 1502). Consolidated text in the official AO-Handbuch 2026, Anhang 33: https://ao.bundesfinanzministerium.de/ao/2026/Anhaenge/BMF-Schreiben-und-gleichlautende-Laendererlasse/Anhang-33/anhang-33.html ; amendment letter: https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Weitere_Steuerthemen/Abgabenordnung/2025-07-14-GoBD-2-aenderung.html |
| `[MwStSystRL]` | Directive 2006/112/EC, Art. 248a, inserted by Directive 2010/45/EU. http://publications.europa.eu/resource/celex/32010L0045 |
| `[MessEG]` | Mess- und Eichgesetz, §§ 3, 31, 33, 37, 60. https://www.gesetze-im-internet.de/messeg/ |
| `[MessEV]` | Mess- und Eichverordnung, § 1. https://www.gesetze-im-internet.de/messev/ |
| `[REA-6A]` | Regelermittlungsausschuss nach § 46 MessEG (at the PTB), Dokument 6-A, "Regeln und Erkenntnisse … für Messgeräte und Zusatzeinrichtungen im Anwendungsbereich der E-Mobilität", Stand 16.03.2017. https://oar.ptb.de/files/download/681c517e53218de84f08e6bd |
| `[AGME]` | Arbeitsgemeinschaft Mess- und Eichwesen, "Messgeräteanforderungen zur Erstattung heimischer Ladekosten für Elektromobile von Arbeitnehmern durch Arbeitgeber", Stand 09.01.2026. https://www.eichamt.sachsen.de/download/AGME/AGME-Infoblatt_E-Mobilitaet_Rueckerstattung_Arbeitgeber_Arbeitnehmer.pdf |
| `[PAngV]` | Preisangabenverordnung, §§ 1, 2, 3, 14. https://www.gesetze-im-internet.de/pangv_2022/ |
| `[AFIR]` | Regulation (EU) 2023/1804, Art. 2, Art. 5 and final provisions (date of application). http://publications.europa.eu/resource/celex/32023R1804 |
| `[LSV]` | Ladesäulenverordnung (recast, in force 2026), §§ 1–3. https://www.gesetze-im-internet.de/lsv_2026/ |
| `[EnWG]` | Energiewirtschaftsgesetz, § 3 (definition of Letztverbraucher). https://www.gesetze-im-internet.de/enwg_2005/__3.html |
| `[KoSIT]` | Koordinierungsstelle für IT-Standards, XRechnung versions. https://xeinkauf.de/xrechnung/versionen-und-bundles/ |
| `[FeRD]` | Forum elektronische Rechnung Deutschland, ZUGFeRD. https://www.ferd-net.de/standards/zugferd |

Mapping table of VAT mandatory items to EN 16931 fields, recommended by `[BMF-2026]` Rn. 9 and not read here: xeinkauf.de/aktuelles/xrechnung/pflichtangaben-nach-ustg-en16931 and www.ferd-net.de/faqs/pflichtangaben-in-e-rechnungen.
