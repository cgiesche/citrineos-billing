# CitrineOS is read through its Hasura GraphQL API, behind one adapter, into a local copy

The effort started with the rule "read CitrineOS through official APIs only". CitrineOS has no official API that lists Transactions: its REST API returns one Transaction by station and id, its webhooks deliver raw OCPP frames without authentication or retry, and its message broker is internal. The only read path that exposes Transactions, Authorizations and Locations is the bundled Hasura GraphQL engine, which is generated from the database schema and carries no stability promise (the step from 1.x to 2.x broke it). CitrineOS's own Operator UI and OCPI server read through it. We accept it, and reword the rule: the extension reads through CitrineOS's Hasura GraphQL API only, never through a direct database connection, and never writes.

Because the schema can change without notice, and because CitrineOS can drop old Transactions (retention window, 12 months by default) and blanks the station on deletion, the extension never reads CitrineOS live. A background poll copies finished Transactions and the list of Authorizations into the billing database, and every screen and document works from that copy.

## Consequences

- All CitrineOS access sits in one adapter. It checks through introspection, at startup and before each poll, that every table and field it reads exists; if not, syncing stops with a clear message and the rest of the app keeps working on the copy.
- The spec names the CitrineOS versions the adapter was tested against; nothing is refused by version number alone.
- The service reads with its own OIDC service client, never with the logged-in Operator's token.
- A Transaction is imported only once CitrineOS marks it finished.
- Every poll compares CitrineOS with the copy. A changed Transaction that is on an issued document is only marked; the document stays as issued.
- A Transaction that vanishes from CitrineOS keeps its copy.
