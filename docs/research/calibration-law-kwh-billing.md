# Calibration-law rules for kWh billing without signed meter values (Germany)

Research for ticket #20 of the wayfinder map (#1). Legal position as of **2026-12-10**.

> **Not legal advice.** This is fact-finding for a software spec, done from published primary sources by a non-lawyer. It reports what the law and the authorities' guidance say; it does not decide what the billing system should do. The competent Landeseichbehörde (state calibration authority) is the body that decides an individual case, and the sources themselves tell Operators to ask it.

## How to read this

- Every claim cites the paragraph or document that owns it. Source keys (e.g. `[MessEG]`, `[REA-6A]`, `[AGME-2026]`) resolve in section 8.
- Three kinds of statement are kept apart:
  - **Statute**: MessEG and MessEV bind everyone.
  - **Guidance**: REA documents (the rule-finding committee at the PTB under § 46 MessEG) give a *presumption* of compliance when followed (§ 7, § 34 `[MessEG]`); AGME sheets are the published reading of the state calibration authorities, who enforce the law; ministry and NOW material explains practice. None of these is statute, and the AGME sheets carry an express disclaimer of liability.
  - **Inference**: conclusions drawn by the researcher are marked *Inference*. They are not quotations.
- Vocabulary follows `CONTEXT.md`: Operator, Customer, Transaction, Authorization, Invoice, Charging Receipt, Tariff, Cost Basis, Held Transaction. "Station" means the Operator's charging station. German legal terms are kept where they are terms of art: *Messgeräteverwender* (the one who operates the measuring instrument), *Messwertverwender* (the one who uses the measured values, e.g. to bill).
- This file goes deeper on a topic that section 6.1 of `docs/research/german-invoice-law.md` (branch `research/german-invoice-law`) only outlined. Where the two overlap they agree; this file additionally read MessEV Anlage 2 from the regulation itself and the consolidated REA rules of 2025.

## Short answer

1. **Scope.** Calibration law applies whenever charging is billed by a measured quantity (energy, time or power) in *geschäftlicher Verkehr*, which the regulation defines as any activity that is not purely private, internal to one business, or official. Whether the charge point is public is irrelevant to the calibration authorities. There is no exemption for small Operators as such; the only size-related exemption is a de-minimis rule (at most 5 EUR per business transaction and at most 2,000 EUR yearly turnover, both indexed) that the Operator must be able to substantiate. Flat-fee or free charging is outside calibration law.
2. **What conformity means.** The whole chain from the meter to the Customer's ability to check the bill is regulated, not the meter alone: a conformity-assessed (or validly calibrated) instrument whose assessed scope covers the billing model, tamper-protected storage and transmission of the values, a permanent record of each measurement with proof on request, and a bill the Customer can verify in a simple manner. In the solution the REA describes, the station signs each record, the operator stores the signed records, and the Customer receives them together with a verification tool ("Transparenzsoftware"). Backend and billing software are then outside the certified instrument, but only because the signature makes later tampering detectable.
3. **Unsigned register readings.** No statute uses the word "signature". The statute demands a compliant instrument used as intended, protection of stored and transmitted values against falsification, and a permanent, provable record. The signature is the REA's presumed-compliant way to meet that; other solutions with the same protection level are expressly allowed but none is described. No general transition or tolerance rule in force in 2026 was found: the DC tolerance ended on 31 March 2019, and since then only individual retrofit orders by the state authority exist. The one published relief is the AGME's home-reimbursement case (point 5). Using or stating values from a non-compliant instrument is an administrative offence with fines up to 50,000 EUR.
4. **Invoice content and verification.** The statute lists no fields. It requires that the recipient can verify the measured values on the bill in a simple manner and gets the aids needed for that (§ 33 Abs. 3 `[MessEG]`). Guidance fills this in: start and end reading or the difference, unit, timestamp, station or meter ID, customer or transaction identification, and the signed record plus verification software. Energy must be a difference of readings of the same instrument; substitute values must not be formed; timestamps from a non-certified clock must not drive a time-dependent price. The Customer may also request the permanent proof of the measurement and may apply for an official test of the instrument (Befundprüfung).
5. **Charging Receipt.** Calibration law does not hinge on whether a document is an invoice or creates a receivable. § 33 Abs. 1 covers any stating or using of measured values in *geschäftlicher Verkehr*; only § 33 Abs. 3 is worded for "Rechnungen". The AGME treats an employee's home-charging reimbursement claim as inside calibration law, but with a lighter requirement: an ordinary conformity-assessed electricity meter (MID meter) suffices if it is permanently installed, measures only the vehicle, serves one contract partner, and the price per kWh is constant over a long period. Signed records and permanent storage are then not required. Tax guidance says the opposite about the meter (it need not be calibration-compliant), but for tax purposes only.

## 1. Which stations and billing situations are covered

### 1.1 The statutory test

- MessEG and MessEV apply to measuring instruments that determine "Messgrößen bei der Lieferung von Elektrizität" and are intended for use in *geschäftlicher oder amtlicher Verkehr* (§ 1 Abs. 1 Nr. 6, Abs. 2 Nr. 1 `[MessEV]`; § 1 Nr. 1, Nr. 4 `[MessEG]`, which also brings the measured values themselves into scope).
- *Geschäftlicher Verkehr* is "jede Tätigkeit, die nicht rein privater, innerbetrieblicher oder amtlicher Natur ist, sofern dabei Messwerte ermittelt oder verwendet werden, die geeignet sind, den wirtschaftlichen Wert einer Sache oder einer Dienstleistung näher zu bestimmen" (§ 6 Nr. 6 `[MessEV]`).
- "Using an instrument" means operating it or keeping it ready to determine measured values in such dealings; "using measured values" means the required use of an instrument's results in such dealings (§ 3 Nr. 22, 23 `[MessEG]`). The official reasoning adds that a use only counts if the value is relevant to the purpose; measurements "die für die Leistungsbeziehung und Rechnungsstellung nicht relevant sind, wie etwa Funktionsüberwachungen im Rahmen einer Pauschalabrechnung (flat rate)" are excluded (reasoning on § 3 Nr. 22, 23, quoted in `[AGME-2017-MW]`).
- The burden of proving that a use falls under an exemption lies on the user (§ 5 Abs. 5 `[MessEV]`).

### 1.2 Business model decides, not public access

- The federal ministry's 2019 report to the state economics ministers: whether calibration law applies to a station "hängt … vom Geschäftsmodell des Verwenders ab". Flat billing (a fixed amount without recording time, energy or power) and free charging are outside; "Bei der Abrechnung von Ladevorgängen nach Zeit, Leistung oder Energie findet das Mess- und Eichrecht hingegen Anwendung" (`[BMWi-2019]`).
- The wording "Messgrößen bei der Lieferung von Elektrizität" was chosen deliberately so that time-based billing is covered too since 1 January 2015 (`[BMWi-2019]`).
- Public versus non-public: for billing individual charging sessions by energy, "Die Unterscheidung zwischen öffentlich zugänglichen Ladepunkten und nicht öffentlich zugänglichen Ladepunkten im Sinne des § 2 Nr. 5 der Ladesäulenverordnung ist hierbei unerheblich" (`[AGME-2026]` page 2).
- Workplace charging: an employer who bills employees individually by energy needs permanent recording and proof on request under MessEV Anlage 2 Nr. 10, so that sessions of changing users can be attributed and billed correctly (`[AGME-2026]` page 2).
- Examples the authorities give for *geschäftlicher Verkehr* outside classic commerce: billing energy or water by meter between a condominium association and an owner, between landlord and tenant, or between an allotment club and its members; the duty "kann nicht durch vertraglich gefasste Vereinbarungen zwischen den Vertragspartnern umgangen werden" (`[AGME-2022]`).

*Inference:* a small Operator who bills third parties (neighbours, tenants, guests, a company-car driver's employer via the driver) by kWh acts in *geschäftlicher Verkehr*. The sources read give no example of charging that stays "rein privat" although money changes hands; billing within one household was not addressed by any source.

### 1.3 Exemptions that could matter

| Exemption | Content | Source |
| --- | --- | --- |
| De minimis | Services of at most 5 EUR per business transaction, if the user can substantiate a yearly turnover of at most 2,000 EUR with services determined by such instruments. Both amounts are adjusted every three years to the consumer price index; the PTB publishes the adjusted amounts in the Bundesanzeiger. | § 5 Abs. 1 Nr. 11 `[MessEV]` |
| Closed site, commercial partners | On application to the state authority, for line-bound services between constant *commercial* contract partners on the same delimited site, with consent, a quality system, and a five-year limit. | § 35 `[MessEG]` |
| Flat or free | No measured value is used for billing, so there is no "use". | § 3 Nr. 22, 23 `[MessEG]` with reasoning; `[BMWi-2019]` |

- The currently published, index-adjusted de-minimis amounts were **not found** (section 7).
- *Inference:* § 35 does not fit Customers who are private persons, because it requires commercial contract partners.
- A flat fee avoids calibration law but can collide with price-display law where the Operator offers electricity to consumers as a business: the PAngV requires the price per kilowatt-hour (§ 14 Abs. 1, 4 `[PAngV]`), and the ministry stated in 2019 that a session fee "verstößt … gegen die Preisangabenverordnung (PAngV), die eine Abrechnung nach Verbrauch/kWh vorgibt" (`[BMWi-2019]`). § 14 Abs. 2 PAngV, the charging-specific rule, covers only ad hoc charging at publicly accessible charge points. Whether § 14 Abs. 1 reaches a small Operator with a closed group of Customers was not resolved (section 6).

### 1.4 Who carries the duties

- The law separates the *Messgeräteverwender* from the *Messwertverwender*; they can be one person (reasoning on § 33, `[BT-17/12727]` pages 46 to 47). "Operating" requires legal and factual control over the instrument's functions (reasoning on § 3 Nr. 22, quoted in `[AGME-2017-MW]`).
- In charging, the station operator is the instrument user and whoever bills is the value user; the value user has duties of its own, including making sure the values come from a compliant instrument (`[NOW-2026]` pages 4 to 6; § 33 Abs. 2 `[MessEG]`).

*Inference:* the Operator, who runs the station and issues the documents, is both. The supplier of billing software is neither, but the software is the means by which the Operator meets or misses the value user's duties.

## 2. What conformity means beyond the station

### 2.1 Statute

- Only instruments that comply with the law may be used, and only within their intended conditions of use (§ 31 Abs. 1 `[MessEG]`). The user must ensure the essential requirements are met for the whole time of use "und bei der Zusammenschaltung mit anderen Geräten" (§ 31 Abs. 2 Nr. 1), and must not use the instrument uncalibrated (§ 31 Abs. 2 Nr. 3, § 37 Abs. 1).
- A conformity-assessed instrument counts as calibrated for the first calibration period. For "Messgeräte und Zusatzeinrichtungen bei der Lieferung von Elektrizität für Elektrofahrzeuge und an Ladepunkten" that period is eight years (Anlage 7 Nr. 6.7 `[MessEV]`; `[NOW-2026]` pages 5, 8).
- Essential requirements relevant to data handling (Anlage 2 `[MessEV]`, read from the regulation):
  - Nr. 8.4: "Messdaten … die gespeichert oder übertragen werden, sind angemessen gegen versehentliche oder vorsätzliche Verfälschung zu schützen."
  - Nr. 9.1: a display on the instrument may be omitted only if, among other conditions, the result and the data identifying the transaction are recorded permanently so "dass nachträgliche Veränderungen der Messdaten ausgeschlossen sind", and authorised third parties can obtain the values and check "deren Vollständigkeit und Integrität".
  - Nr. 10.1: the instrument must permanently record the result and the data needed to identify the business transaction if the measurement is not repeatable and the instrument is normally used in the absence of one party. Utility meters at permanently connected supply points are exempt from this.
  - Nr. 10.2: on request, permanent proof of the result and of the identifying data must be available when the measurement is completed.
- A *Zusatzeinrichtung* is a device connected to an instrument that serves, among other purposes, "zur erstmaligen Speicherung oder Darstellung von Messergebnissen zum Zweck des Verwendens von Messwerten" or the processing of results for transmission to such a device (§ 3 Nr. 24 Buchst. b, e `[MessEG]`). It is in scope of the law (§ 1 Nr. 3 `[MessEG]`) and must meet the requirements relevant to its function (§ 7 Abs. 3 `[MessEV]`).

*Inference:* if a backend were the first and only place where the billing-relevant result is stored, the statutory definition of a Zusatzeinrichtung would describe it. The REA solution in 2.2 avoids this by keeping the legally relevant record and its protection inside the certified instrument.

### 2.2 The REA's concretisation (presumption of compliance)

`[REA-6A]`, dated 16 March 2017, is still the document the consolidated REA rules of 28 October 2025 name for instrument category 6.8, "Messgeräte und Zusatzeinrichtungen im Anwendungsbereich E-Mobilität", both for the instrument requirements and for the user duties under § 31 Abs. 2 Nr. 1 and § 33 Abs. 3 MessEG (`[REA-2025]` section 6.8).

- Stored and transmitted data must be protected against accidental and intentional change and be authentically traceable to the measurement (requirements LS1 to LS8, DK1 to DK8, taken from the WELMEC 7.2 software guide; `[REA-6A]` 1.2.2).
- Minimum content of a record for compliant storage or transmission when the sale is not completed on the spot: measured value (start and end reading or the difference), unit, timestamp, unique ID of the charging device (EVSE ID or meter ID), identification of the customer (contract ID, session ID, card UID or transaction ID), and a "Kryptographische Signatur des gesamten Datensatzes zur Gewährleistung der Prüfbarkeit von Integrität und Authentizität" (`[REA-6A]` 1.2.2).
- The worked example: remote reading and billing run over a non-interfering interface, "mittels OCPP oder vergleichbarer geeigneter Protokolle über HTTPS, TLS und TCP"; the sent data carry a hash and a public-key signature whose private key sits behind a calibration seal in the station; the receiver verifies integrity and authenticity by checking the signature (DK9) (`[REA-6A]` 1.2.6).
- Storage "kann an beliebiger Stelle (auch entfernt) innerhalb des Messgeräts erfolgen" and must last "bis zum Ende der vorgeschriebenen Einspruchsfristen" (`[REA-6A]` 1.2.4).
- "Andere Realisierungen, die dasselbe Schutzniveau erreichen, werden dadurch in keiner Weise eingeschränkt und stellen ebenfalls akzeptable Lösungen dar" (`[REA-6A]` 1.2.6).
- AC meters in this field must at least meet accuracy class A of the Measuring Instruments Directive (`[REA-6A]` 3.1).

*Inference:* in the example the transport encryption (TLS) appears alongside the signature, not instead of it; the requirements for intentional change and authenticity (DK3, DK4) are met by the signature. The sources do not say that an encrypted channel alone would do.

### 2.3 What the authorities say this means for operator and biller

- "Erst ein durch die Physikalisch-Technische Bundesanstalt (PTB) positiv bewertetes Gesamtsystem … aus Ladeeinrichtung, Messeinrichtung und Messwertübermittlung/Abrechnung kann eichrechtskonform betrieben werden" (`[NOW-2019]`, an information sheet of the federally owned NOW GmbH).
- The assessed scope must include the functions for the intended billing model: for billing by kWh, the energy measurement must be certified; for time-dependent pricing a certified, trustworthy time synchronisation is needed, and "Ein einfacher als 'informativ' zertifizierter Zeitstempel zu Start und Ende reicht nicht aus" (`[NOW-2026]` pages 5, 6).
- The value user must ensure "dass dem Kunden alle Informationen zur Überprüfung der Rechnung zur Verfügung stehen. Hierzu gehören unter anderem die Übersendung der signierten Datensätze (Datentupel) aus den Messgeräten sowie die Bereitstellung von Hilfsmitteln wie zum Beispiel einer Transparenzsoftware" (`[NOW-2026]` page 5).
- The station's accompanying documents contain conditions for operator and biller, for example permitted authentication and billing forms, the procedure for permanent storage, and the user's access to the permanent proof of the measurement. "Die Auflagen werden im Produktivbetrieb oftmals nicht oder nicht korrekt umgesetzt, sodass empfindliche Strafen bei der Verwendungsüberwachung drohen können" (`[NOW-2026]` page 7).
- One manufacturer's published conditions, reproduced from its type-examination certificate, show what such conditions look like (`[EX-COND]`; an example only, each station model has its own):
  - The operator must store the signed data packets read from the station gaplessly and permanently on dedicated hardware and keep them available to authorised third parties, at least until statutory remedy periods for the transaction have expired. "Für nicht vorhandene Daten dürfen für Abrechnungszwecke keine Ersatzwerte gebildet werden."
  - The biller must give the Customer the billing-relevant data packets including signature automatically, at the latest when the invoice is issued, in a form that can be checked with the transparency software, and must make that software available. "Die Zurverfügungstellung kann über eichrechtlich nicht geprüfte Kanäle erfolgen."
  - The biller must be able to prove which means of identification started the session behind each billed value.
  - The biller may only use values that exist in the station's or the operator's store.
  - Timestamps from a clock that is not certified "dürfen … nicht für eine Tarifierung der Messwerte verwendet werden".
  - The same document describes the signed record arriving in the OCPP 1.6 `StopTransaction` message as a sampled value, to be extracted and stored unchanged by the backend.

*Inference:* in this architecture neither the backend nor the billing software is itself conformity-assessed; they are "nicht geprüfte Kanäle". What the conditions demand of them is to store the signed records unaltered and completely, to bill only from values those records contain, to tie each billed value to the identification used, and to pass the records and the verification tool on to the Customer.

## 3. Billing by kWh from unsigned register readings

### 3.1 What the statute requires and what it does not say

- The statute nowhere names a signature. It requires a compliant instrument used as intended and values traceable to its result (§ 33 Abs. 1 `[MessEG]`; "bestimmungsgemäß" means in line with § 31 Abs. 1 and Abs. 2 Nr. 1, reasoning in `[BT-17/12727]` pages 46 to 47), protection of stored and transmitted data (Anlage 2 Nr. 8.4 `[MessEV]`), and the permanent record and proof of Anlage 2 Nr. 10.
- The signature is the REA's solution. Following the REA gives the presumption of compliance (§ 7 Abs. 1, § 34 `[MessEG]`; `[REA-2025]` 6.8); not following it does not by itself make a solution unlawful, but the presumption is then missing and equivalence has to be shown (`[REA-6A]` 1.2.6).
- The calibration authorities: every compliant category-6.8 instrument meets Anlage 2 Nr. 10, "es sind jedoch auch andere, technisch weniger aufwändigere und dennoch eichrechtskonforme Lösungen denkbar" (`[AGME-2026]` page 2). The sheet does not describe such a solution.

*Inference:* the decisive question for a station is therefore not "signed or unsigned" as such, but whether the station as placed on the market is conformity-assessed for kWh billing of charging sessions and is operated within the conditions of that assessment. Periodic unsigned register readings sent over OCPP 1.6 are not, on any source read, a recognised way to meet Anlage 2 Nr. 8.4 and Nr. 10 for sessions of changing users. Whether a particular station model has an assessment that covers a solution without signatures (for example with a certified local display and local permanent memory) can only be read from that model's certificate and operating conditions; this was not researched because it depends on the hardware.

### 3.2 A compliant meter inside the station is not enough for changing users

- A meter of the kind used for household supply is expressly exempt from Anlage 2 Nr. 10 because it measures a utility service drawn by one contract partner through a permanently connected supply point (Anlage 2 Nr. 10.1 Satz 2, § 6 Nr. 16 `[MessEV]`; `[AGME-2026]` page 1).
- Charging is different: the measurement is not repeatable and normally happens in the absence of one party, so Nr. 10 applies; "Beides ist beim Laden von Elektrofahrzeugen regelmäßig der Fall" (`[AGME-2026]` page 1).
- For individual billing of changing users, permanent recording and proof by the instrument are required (`[AGME-2026]` page 2).

### 3.3 The cases in which the authorities accept less

| Case | Condition | Source |
| --- | --- | --- |
| Home-charging reimbursement | Energy measured by a meter permanently connected to the grid that records only the energy transferred to the vehicle; energy drawn through it by only one contract partner; meter conformity-assessed or validly calibrated and used correctly. Then permanent storage, technically secured attribution of values to sessions and provision of proofs are "nicht notwendig". | `[AGME-2026]` page 1 |
| Same case, kind of meter | With a time-constant price per kWh over a longer (for example yearly) term, an ordinary MID meter within its calibration period suffices. With quarter-hourly values and frequent price changes, a meter that also meets the national requirements is needed. | `[AGME-2026]` page 1 |
| Always | Only differences of readings from the same instrument may be used. An MID meter as a mobile meter in a charging cable is not permitted. | `[AGME-2026]` page 1 |
| Derived values | Values formed as sum, difference, product or quotient of values from compliant instruments may be stated and used "im Bereich der leitungsgebundenen Energieversorgung mit Elektrizität", if the calculation and the values are suitable for the purpose. | § 25 Satz 1 Nr. 7 `[MessEV]` |

- The AGME describes the relieved case with the employee as the person who uses the measured energy to compute a reimbursement by the employer. It does not describe an Operator who invoices third parties from an MID meter (section 6).
- § 25 Nr. 7 MessEV presupposes values from a compliant instrument; it does not make values from a non-compliant one usable.

### 3.4 Transition and tolerance rules

| Rule | Status | Source |
| --- | --- | --- |
| Anlage 2 Nr. 10 need not be met for non-MID instruments | Expired 31 December 2016 | § 58 Abs. 5 `[MessEV]` |
| AC meter allowed in DC stations up to 50 kW | Only for stations placed on the market by 31 December 2017, with a notice to those affected | `[REA-6A]` 3.2 |
| No enforcement against DC fast chargers with AC-side metering, against a 20 % deduction and a notice on the invoice | Ended 31 March 2019 | `[AGME-2017-DC]` |
| Retrofit plans | Since 2019: operators report non-compliant stations and submit a retrofit plan; the state authority issues an individual order with an individual deadline. "Eine vorgegebene feste Frist … gibt es damit nicht." The ministry stresses that this works "ohne übergangsweise pauschale Duldung eines rechtswidrigen Zustands". | `[BMWi-2019]`; `[NOW-2019]` |
| State practice 2022 (Thuringia) | "Es wird keine Duldung von neuen nichteichrechtskonformen Ladesäulen ausgesprochen." No shutdown or sanction had been imposed until then; existing stations were expected to be retrofitted or replaced by the end of 2023. | `[TH-2022]` |
| Existing non-public stations to be opened for paid use | "In diesem Fall ist die zuständige Landeseichbehörde zu kontaktieren und das weitere Vorgehen abzustimmen." | `[NOW-2026]` page 11 |
| Duty to notify new instruments to the authority (§ 32 MessEG) | Repealed with effect from 1 January 2025; the calibration duty is unaffected | `[AGME-2024]`; `[MessEG]` |

No general transition rule, grandfathering rule or published tolerance for unsigned kWh billing that is in force in 2026 was found. "Jeglicher Betrieb nicht-konformer Systeme ist nicht rechtskonform" (`[NOW-2026]` page 2).

### 3.5 Consequences of non-compliance

- Administrative offences (§ 60 Abs. 1 `[MessEG]`): using a non-compliant instrument (Nr. 14), failing to ensure the essential requirements (Nr. 15), stating or using a value contrary to § 33 Abs. 1 (Nr. 19), failing to make an invoice verifiable (Nr. 20). Fines up to 50,000 EUR for Nr. 14, 15 and 19, up to 20,000 EUR for Nr. 20 (§ 60 Abs. 2). Negligence suffices.
- The authority may test the instrument, prohibit its use, or seize it (§ 55 Abs. 1 `[MessEG]`).
- Civil law, under the predecessor statute: the Federal Court of Justice held in 2010 that values from a meter that was no longer calibrated may still be used in a landlord's service-charge statement, but the presumption of correctness is lost and the landlord must prove that the meter measured correctly; the court rejected the view that such values are unusable as such (`[BGH-2010]`). Whether this carries over to charging under the MessEG of 2015 was not verified (section 6).

## 4. What an Invoice must or may state, and what the Customer may verify

### 4.1 Statute

- "Wer Messwerte verwendet, hat 1. dafür zu sorgen, dass Rechnungen, soweit sie auf Messwerten beruhen, von demjenigen, für den die Rechnungen bestimmt sind, in einfacher Weise zur Überprüfung angegebener Messwerte nachvollzogen werden können und 2. für die in Nummer 1 genannten Zwecke erforderlichenfalls geeignete Hilfsmittel bereitzustellen" (§ 33 Abs. 3 `[MessEG]`).
- Purpose: knowing single measured values does not always let a consumer check the bill, for example when values are summed under different tariffs and the instrument does not make that step traceable (`[BT-17/12727]` pages 46 to 47).
- No statute lists Invoice fields for measured values.
- Values may only be stated or used if they come from a properly used instrument and can be traced to its result (§ 33 Abs. 1 `[MessEG]`). This covers stating a value, not only pricing with it.

### 4.2 Guidance

- Data set per session: see 2.2 (`[REA-6A]` 1.2.2). The NOW catalogue pictures an invoice for a charging session with start, end, duration, kWh, EUR per kWh and amount (`[NOW-2026]` page 6).
- Signed records and a transparency tool belong to the information the Customer must get (`[NOW-2026]` page 5); in the example conditions, automatically and at the latest with the invoice (`[EX-COND]`).
- Energy is the difference of two readings of the same instrument (`[AGME-2026]` page 1).
- No substitute values for missing data (`[EX-COND]`).
- Timestamps from a non-certified clock must not be used to assign values to price periods (`[EX-COND]`; `[NOW-2026]` page 6).
- Where an older DC station measures on the AC side, those affected by a value or an invoice must be told that conversion energy is included (`[REA-6A]` 3.2).

*Inference:* prices that do not depend on a measured value (a flat fee per Transaction, a monthly fee) are not "based on measured values" and § 33 Abs. 3 does not reach them. Whether a kWh figure may be shown for information only on a document whose amount is flat is not answered by a source; the reasoning on § 3 Nr. 23 excludes measurements that are not relevant to the service relationship and the billing, which points towards "allowed", but § 33 Abs. 1 forbids *stating* non-compliant values in commercial dealings without that qualification in its own wording.

### 4.3 What the Customer is entitled to

| Entitlement | Source |
| --- | --- |
| To verify the measured values on the bill in a simple manner, with aids provided by the biller where needed | § 33 Abs. 3 `[MessEG]` |
| On request, permanent proof of the measurement result and of the data identifying the transaction | Anlage 2 Nr. 10.2 `[MessEV]`; `[NOW-2026]` page 7 |
| To see a clear display of the result, or the certified substitute for a display | Anlage 2 Nr. 9.1, 9.2 `[MessEV]` |
| To apply for an official test of the instrument (Befundprüfung) on showing a justified interest in its accuracy; if the instrument fails, its user bears the cost | § 39 Abs. 1 `[MessEG]`; `[AGME-2022]` |

Retention of the measurement records: "bis zum Ende der vorgeschriebenen Einspruchsfristen" (`[REA-6A]` 1.2.4), in the example conditions at least until statutory remedy periods for the transaction have expired (`[EX-COND]`). No source gives a number of years. Records of maintenance and interventions on the instrument must be kept until three months after the calibration period ends, at most five years (§ 31 Abs. 2 Nr. 4 `[MessEG]`).

## 5. Does a statement that creates no receivable fall under the same rules?

### 5.1 The statutory criteria

- The criterion is use in *geschäftlicher Verkehr* of values "die geeignet sind, den wirtschaftlichen Wert einer Sache oder einer Dienstleistung näher zu bestimmen" (§ 6 Nr. 6 `[MessEV]`). Neither MessEG nor MessEV mentions a receivable, a tax document or VAT.
- § 33 Abs. 1 and 2 MessEG apply to every stating or using of values. § 33 Abs. 3 is worded for "Rechnungen". The MessEG does not define "Rechnung" (§§ 2, 3 `[MessEG]` contain no definition), and the reasoning speaks of the consumer's ability to check "seiner Rechnung" (`[BT-17/12727]` pages 46 to 47).

*Inference:* a Charging Receipt that states kWh so that an employer can compute a reimbursement states measured values that determine an economic value. § 33 Abs. 1 is not limited to invoices, so the missing receivable does not take the document out of calibration law. Whether § 33 Abs. 3 (verifiability and aids) applies to a document that is not an invoice in the tax sense is not settled by any source read; the provision's purpose would cover any bill-like statement.

### 5.2 The authorities' position on reimbursement

- "Der Anwendungsbereich des Mess- und Eichgesetzes ist eröffnet, wenn Ladekosten für Elektrofahrzeuge auf Basis der übertragenen elektrischen Energie berechnet werden; zu diesem Zweck geschäftlich verwendete Messwerte müssen mit einem eichrechtskonformen Messgerät ermittelt werden" (`[AGME-2026]` page 1). The sheet's subject is precisely the reimbursement of an employee's home-charging costs by the employer.
- The relief of section 3.3 applies: with the three conditions met, "kann aus Sicht der Eichbehörden der Arbeitnehmer die mit diesem Messgerät ermittelte Ladeenergie zur Berechnung einer Kostenerstattung durch den Arbeitgeber verwenden"; permanent storage, secured attribution to sessions and proofs are not necessary, and the instrument need not be a category-6.8 device (`[AGME-2026]` page 1).

*Inference for the Charging Receipt:*

- The relief is tied to the meter and the constellation, not to the document. A Cost Basis with a constant price (the household supplier's price or the yearly Strompreispauschale) matches the "zeitlich konstanter Tarif" variant in which a plain MID meter suffices. A quantity-only Charging Receipt still states a measured value that the employer prices.
- The condition "nur von einem Vertragspartner bezogen" is written for one employee at their own home charger. A Station used by several Customers, or by an invoiced Customer and a receipt-only Customer, is not the constellation the sheet describes; the sheet's second page then points to permanent recording and proof. No source addresses this mixed case.
- Unsigned readings are therefore not an obstacle in the relieved case, but a conformity-assessed or validly calibrated meter is still required by the authorities, and the readings must come from that one meter.

### 5.3 Tax guidance says something different about the meter

The tax administration states that the separate meter used to prove home-charging quantities need not be calibration-compliant (BMF letter of 21 July 2026, Rn. 19 as amended; Bavarian tax office answers no. 1.1; both as recorded in `docs/research/charging-receipt-reimbursement.md` on branch `research/charging-receipt-reimbursement`, not re-read for this ticket). The AGME sheet was reissued on 9 January 2026, after the BMF letter of 11 November 2025, and keeps its requirement. The two statements answer different questions: what the tax office accepts as proof, and what calibration law demands of values used between employee and employer. Neither source refers to the other.

## 6. Where sources conflict or the position is unclear

1. **Tax versus calibration authorities on the reimbursement meter** (5.3). An employer can accept a quantity for wage tax that the calibration authorities would not accept as a basis for computing the reimbursement.
2. **Signature as requirement or as one solution.** Statute and REA leave room for equivalent solutions (`[REA-6A]` 1.2.6; `[AGME-2026]` page 2). Practice material presents signed records and transparency software as *the* duty (`[NOW-2026]` page 5). No source describes an accepted alternative concretely.
3. **Small Operator invoicing a few known Customers from a station with only an MID meter.** The AGME's relief is written for the employee's own reimbursement; its statement on billing changing users is written for an employer's workplace. A private or semi-private Operator with a handful of Authorizations sits between the two and is not addressed. The sources' own advice for unclear cases is to contact the Landeseichbehörde (`[NOW-2026]` pages 2, 11).
4. **"Rein privat".** The boundary of the definition in § 6 Nr. 6 MessEV for charging among relatives or within a household is not illustrated in any source read.
5. **§ 33 Abs. 3 and non-invoice statements** (5.1).
6. **Informational kWh on a flat-priced document** (4.2).
7. **Flat fee and the PAngV.** A flat fee avoids calibration law; the ministry considered session fees incompatible with the PAngV in 2019 (`[BMWi-2019]`). The PAngV was recast in 2022, and its charging-specific § 14 Abs. 2 covers only public ad hoc charging. Whether § 14 Abs. 1 (price per kWh when a business offers electricity to consumers) binds a small Operator with a closed Customer group was not resolved; it also depends on whether the Operator is an "Unternehmer" and the Customer a "Verbraucher" (§ 2 Nr. 8, 9 `[PAngV]`).
8. **Civil-law effect of non-compliant values.** `[BGH-2010]` concerns the old Eichgesetz and tenancy law. Whether a Customer could refuse payment of a kWh Invoice based on non-compliant values under the MessEG was not researched in case law.
9. **§ 25 Satz 1 Nr. 7 MessEV and charging.** Whether supplying a vehicle at a charge point counts as "leitungsgebundene Energieversorgung mit Elektrizität" in that provision is not stated in any source read.
10. **Enforcement reality.** Official material up to 2022 reports no sanctions and limited inspection capacity (`[TH-2022]`); the 2026 catalogue warns of "empfindliche Strafen" (`[NOW-2026]` page 7). No enforcement statistics for private or semi-private stations were found.

## 7. Not verified

- **Current de-minimis amounts** under § 5 Abs. 1 Nr. 11 MessEV: only the base amounts in the regulation (5 EUR, 2,000 EUR) were read; the PTB's index-adjusted publication in the Bundesanzeiger was not found.
- **Ladesäulenverordnung.** Its text could not be retrieved from gesetze-im-internet.de (HTTP 404 on 2026-12-10); whether it is still in force in the form the AGME sheet and § 14 Abs. 2 PAngV cite was not checked. The definition of "öffentlich zugänglich" is therefore cited only through `[AGME-2026]`. The EU regulation on alternative fuels infrastructure (AFIR) was not read for this ticket; it addresses publicly accessible charge points.
- **The Operator's station model**: whether it contains an MID meter, whether it is conformity-assessed as a charging device, and what its certificate demands. This is hardware fact-finding, not legal research.
- **OCPP 1.6 signed data.** That OCPP 1.6 can carry a signed record as a sampled value is taken from `[EX-COND]`; the OCPP specification itself was not read for this ticket.
- **`[EX-COND]`** is a manufacturer's reproduction of its certificate conditions (revision of 2022), not the certificate. Its § 32 notification condition is outdated since 2025. The wording of such conditions differs per model.
- **BMWi legal opinion of 24 August 2018** on price display and billing of charging current (cited in `[NOW-2019]` and `[BMWi-2019]`) was not read.
- **AGME sheets of 2016 and 2019** ("Eichrechtliche Grundlagen im Bereich der Elektromobilität", 31.05.2016; "Umgang mit AC- und DC-Ladeinfrastruktur … ab dem 01.04.2019", 03.04.2019) are cited by `[NOW-2019]` but are no longer on the AGME's document list; not read.
- **PTB web pages on e-mobility**: the page tried returned 404; no PTB FAQ was read. PTB content is represented by `[REA-6A]`, `[REA-2025]` and the PTB's co-authorship of `[NOW-2026]`.
- **`[BGH-2010]`** was read from a third-party reproduction of the judgment text, not from the court's own site.
- **Tax sources in 5.3** were taken from the earlier research file, not re-read.
- **`[TH-2022]`** is one state's answer from 2022; no equivalent statement from the Operator's own state or from a later year was searched for.
- No commentary literature and no case law on the MessEG of 2015 was searched.

## 8. Sources

All read on 2026-12-10 unless noted.

| Key | Source |
| --- | --- |
| `[MessEG]` | Mess- und Eichgesetz of 25 July 2013, last amended by Art. 38 of the Act of 23 October 2024 (BGBl. 2024 I Nr. 323). §§ 1, 3, 7, 31 to 37, 39, 55, 60 read. https://www.gesetze-im-internet.de/messeg/BJNR272300013.html |
| `[MessEV]` | Mess- und Eichverordnung of 11 December 2014, last amended by Art. 13 of the Ordinance of 11 December 2024 (BGBl. 2024 I Nr. 411). §§ 1, 5, 6, 7, 22 to 25, 34, 58, Anlage 2, Anlage 7 Nr. 6 read. https://www.gesetze-im-internet.de/messev/BJNR201100014.html |
| `[BT-17/12727]` | Federal Government, draft of the Act reorganising legal metrology, with reasoning, Bundestag printed paper 17/12727; reasoning on §§ 33 to 36 read. https://dserver.bundestag.de/btd/17/127/1712727.pdf |
| `[REA-6A]` | Regelermittlungsausschuss nach § 46 MessEG (at the PTB), Dokument 6-A, "Regeln und Erkenntnisse … für Messgeräte und Zusatzeinrichtungen im Anwendungsbereich der E-Mobilität", as of 16 March 2017. Read in full. https://doi.org/10.7795/510.20170316B (file: https://oar.ptb.de/files/download/681c517e53218de84f08e6bd) |
| `[REA-2025]` | PTB, "Ermittelte Regeln und Erkenntnisse des Regelermittlungsausschusses nach § 46 des Mess- und Eichgesetzes", as of 28 October 2025, section 6.8 read. https://doi.org/10.7795/510.20260121. Announced in the Bundesanzeiger: BAnz AT 04.03.2026 B7. |
| `[AGME-2026]` | Arbeitsgemeinschaft Mess- und Eichwesen, "Messgeräteanforderungen zur Erstattung heimischer Ladekosten für Elektromobile von Arbeitnehmern durch Arbeitgeber", as of 9 January 2026. Read in full. https://www.eichamt.sachsen.de/download/AGME/AGME-Infoblatt_E-Mobilitaet_Rueckerstattung_Arbeitgeber_Arbeitnehmer.pdf (also listed under "Fachinformationen" on https://www.eichamt.de) |
| `[AGME-2024]` | AGME, "Aufhebung der Anzeigepflicht nach § 32 MessEG", as of 20 December 2024. Via "Fachinformationen" on https://www.eichamt.de |
| `[AGME-2022]` | AGME, "Richtig gemessen und abgerechnet: Messgeräte für Elektrizität, Gas, Wasser oder Wärme", as of 21 September 2022. Via "Fachinformationen" on https://www.eichamt.de; also https://eichamt.sachsen.de/download/AGME/AGME-Infoblatt_Elektrizitaet_Gas_Wasser_Waerme.pdf |
| `[AGME-2017-MW]` | AGME, "Angeben und Verwenden von Messwerten. Wer ist Verwender von Messgeräten und Messwerten …", as of 5 July 2017; definitions part read, including its quotation of the official reasoning on § 3 Nr. 22, 23 MessEG. Via "Fachinformationen" on https://www.eichamt.de |
| `[AGME-2017-DC]` | AGME, "Umgang mit DC-Ladesäulen im Rahmen des Mess- und Eichrechts", as of 29 November 2017. https://www.eichamt.sachsen.de/download/AGME/DC-Ladesaeulen.pdf |
| `[NOW-2026]` | NOW GmbH (Nationale Leitstelle Ladeinfrastruktur) in cooperation with the AGME and the PTB, "Mess- und Eichrecht in der Ladeinfrastruktur. Frage-Antwort-Katalog", as of June 2026. Read in full. Distributed by the AGME via "Fachinformationen" on https://www.eichamt.de; publisher https://www.nationale-leitstelle.de |
| `[NOW-2019]` | NOW GmbH, "Information zum Mess- und Eichrecht und zur Preisangabenverordnung", as of 28 June 2019. https://wtsh.de/file/emo-merkblatt.pdf |
| `[BMWi-2019]` | Federal Ministry for Economic Affairs and Energy, report for the Amtschefkonferenz of 28 May 2019 / Wirtschaftsministerkonferenz of 25 and 26 June 2019, item 14, "Mess- und eichrechtliche Anforderungen an Ladesäulen". Printed as annex to `[TH-2022]`. |
| `[TH-2022]` | Thüringer Landtag, printed paper 7/6386 of 26 September 2022, answer of the state government to the minor interpellation "Nicht eichrechtskonforme Ladesäulen für Elektromobilität in Thüringen". https://parldok.thueringer-landtag.de/ParlDok/dokument/88831/nicht_eichrechtskonforme_ladesaeulen_fuer_elektromobilitaet_in_thueringen.pdf |
| `[PAngV]` | Preisangabenverordnung, §§ 1, 2, 3, 14. https://www.gesetze-im-internet.de/pangv_2022/__14.html |
| `[BGH-2010]` | Bundesgerichtshof, judgment of 17 November 2010, VIII ZR 112/10. Read from a reproduction: https://lexetius.com/2010,6659 |
| `[EX-COND]` | Example of certificate conditions as published by a station manufacturer: Porsche Engineering Services GmbH, "Hinweise zur eichrechtlich konformen Verwendung der Ladeeinrichtung", Rev. 2.2, 2022, sections 5.3.1, 5.3.2 and 8.3. https://a.storyblok.com/f/288757/x/e6bb6e378c/pe-de-eichrechtliche-hinweise-rev-22.pdf. Illustrative only; not a primary legal source. |
