# Billing Mode lives on the Assignment, not on the Customer

Whether Transactions end up on an Invoice or on a Charging Receipt is decided per Assignment (one Authorization, one Customer, one period), with the Customer only supplying a default. One person can hold a private card that is invoiced and a company-car card that is receipt-only; putting the Billing Mode on the Customer would force two Customer records for one person, and putting it on the Authorization would lose it when a card changes hands.

## Consequences

- One Customer can receive both Invoices and Charging Receipts in the same period.
- The Billing Mode of an Assignment never changes; switching it means ending the Assignment and starting a new one.
- Vehicle reference and employer text belong to a receipt-only Assignment, not to the Customer.
