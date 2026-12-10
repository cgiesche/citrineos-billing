# Retention ends by manual Purge, never by anonymisation or automatic deletion

Personal data that the law obliges the Operator to keep is neither anonymised nor deleted by the system on its own. A Customer with issued documents can only become an Archived Customer; a Customer without any is deleted outright. When a Retention Period has ended the system lists the document as expired, and a User removes it by a Purge. The Purge takes the document, its PDF, its Deliveries and the copied Transactions that no other document holds, and leaves a stub with the number, the kind of document, the date of Issue and the Purge itself. Data on no issued document (Unassigned, Dismissed, Held and exempt Transactions, with the Assignments and Exemptions nothing else refers to) becomes purgeable after a horizon the Operator configures, three years after the end of the year by default.

Anonymising a Customer's master data was rejected because every issued document holds a frozen copy of it, so the Customer would stay identifiable for as long as the document exists. Automatic deletion at the end of the period was rejected because an open tax assessment extends the period and the system cannot know of one; deleting a document the tax office may still demand is the worse error at the scale of tens of Customers.

## Consequences

- An erasure request against retained documents is answered by archiving the Customer; erasure itself happens years later and only if a User carries out the Purge. The system reminds, it does not enforce.
- Archiving is refused while the Customer has a Draft or an Uninvoiced or Unreceipted Transaction, so no Archived Customer holds Transactions that can no longer reach a document.
- Stubs are kept indefinitely. They make gaps in a number range explainable and let surviving documents that name a purged one still resolve.
- The sync ignores Transactions older than the retention horizon; otherwise the next poll would copy purged Transactions back from CitrineOS.
- A Retention Period is one Reference Value per kind of document and covers the data the document was made from. There is no separate, longer class for that data.
- A User record lives as long as a retained act names it. A Purge is such an act and sits on the stub, so the record of a User who has purged is kept.
- Purged data survives in the Operator's backups until they rotate out; the system has no control over that.
