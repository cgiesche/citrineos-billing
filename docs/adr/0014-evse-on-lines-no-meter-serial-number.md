# Lines name the EVSE, and no document prints a meter serial number

A Station can have several EVSEs, so its name alone does not say where a Transaction took place. Below the Station, a line now prints the public EVSE ID CitrineOS holds for the EVSE of the Transaction. Where it holds none and the Station has several EVSEs, it prints the number of the EVSE instead; with only one EVSE the name is enough.

The meter serial number is dropped altogether: from the documents, the disclosure text, the list of Stations and the copy. CitrineOS holds one per Station, so with a meter per EVSE it would be wrong for at least one of them. It also comes from the Station's own boot message and shows nowhere in CitrineOS's UI, so the Operator can neither see nor correct what would be printed.

## Consequences

- `Evses.evseId` is meant for the public EVSE ID (eMI3), but CitrineOS takes any text and was seen to hold a UUID. Only a value of the public form is printed.
- The number is the EVSE number of OCPP 2.0.1, or the connector number of OCPP 1.6, which knows no EVSE. The EVSE number CitrineOS holds for an OCPP 1.6 Station is typed in by hand, with 0 as the default of its UI, and is not used.
- Two connectors entered under one EVSE are one EVSE: the line does not tell them apart.
- EVSE data is Station data: it is frozen at Issue, changes reach future documents only and raise no Discrepancy (ADR 0013), and the copy keeps it when CitrineOS deletes the EVSE.
- Issued PDFs do not change. A Cancellation Invoice for an Invoice that printed a meter serial number does not repeat it.
- Lines are numbered, so that a Customer can refer to one and the position a Discrepancy names is found on the document.
