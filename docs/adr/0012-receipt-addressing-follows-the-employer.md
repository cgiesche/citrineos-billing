# A Charging Receipt is addressed to the employer the Assignment names, and the Operator stays its issuer

A Charging Receipt for a home Station is submitted by the Customer to the employer, so a document from the Operator to the Customer reads the wrong way round. Where the Assignment names an employer, the Charging Receipt is now addressed from the Customer to the employer; where it names none, from the Operator to the Customer as before. Addressing is kept apart from issuing: the Operator numbers, freezes, withdraws and retains the document either way, and is printed on it as the issuer.

Making the Customer the issuer would have needed number ranges and retention per Customer, and would have made the document look like the self-made statement that tax offices reject. A switch on the Assignment would have allowed a Charging Receipt addressed to an employer nobody named.

## Consequences

- What is stored are the roles: issuer, Customer, employer. Sender and recipient are derived in one function and never stored. The frozen party formerly called `recipient` is called `customer`.
- An employer cannot merely be mentioned: naming one addresses the Charging Receipt to it. Drafts follow at once; issued PDFs do not change.
- The Operator's logo and contact details are left out where the Customer is the sender; the footer text stays.
- Documents are still delivered to the Customer, never directly to the employer.
- Invoices are not affected: there sender and recipient are the parties of the supply.
