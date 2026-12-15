# Changes to a Station or its Location reach future documents only, and raise no Discrepancy

Whoever runs a Station edits its name, meter serial number or address in CitrineOS without knowing that a billing module reads them. Such an edit must not have consequences they cannot foresee. The sync therefore takes it over for every Transaction that is on no issued document, and for issued documents it does nothing: they keep what Issue froze, and no Discrepancy is raised.

Before, every copied field of a Transaction was compared, so correcting a typo in a street raised one Discrepancy for every Transaction ever billed at that Location. None of them said anything about whether the document was right: it states what was true at Issue.

## Consequences

- Compared are the fields that say what happened in the Transaction: its id, Authorization, token, times, readings, total and stop reason. A change to those still raises a Discrepancy, because it puts the billed quantity or the Customer in doubt.
- Not compared are the Station's id, name and meter serial number and the Location's name and address. Deleting a Station is no difference either.
- A Transaction copied before its Station or Location was deleted keeps what the copy last knew of them, so that a later document can still name them. One first copied after the deletion has nothing to keep.
- Where the readings of a Transaction are read from follows from its own records, not from the protocol its Station speaks now. Otherwise upgrading a Station to OCPP 2.0.1 would lose the readings of its earlier Transactions.
- A document issued with a wrong address is not pointed out. An Operator who wants it corrected cancels or withdraws it and issues it again, which takes the current data.
- Discrepancies of this kind raised earlier are ended by a migration.
