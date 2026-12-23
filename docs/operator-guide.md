# Operator guide

How to install, configure, back up and upgrade CitrineOS Billing, and what the system does not do. Read [Before the first real document](#before-the-first-real-document) and [What the system does not do](#what-the-system-does-not-do) before issuing anything to a real Customer.

The terms in capitals (Operator, Customer, Station, Transaction, Issue and so on) are those of [`CONTEXT.md`](../CONTEXT.md).

**Not legal or tax advice.** The system and this guide contain legal content: tax rules, retention periods, texts printed on documents, and statements about calibration law. None of it is legal or tax advice. Confirm it with a tax advisor before relying on it.

## What you need

- A running CitrineOS **2.1.0** (`citrineos-core` tag `v2.1.0`). This is the one tested version; see [Tested CitrineOS version](#tested-citrineos-version).
- Its Hasura GraphQL endpoint, reachable from the billing service.
- An OpenID Connect provider with discovery, on which you can create two clients. The provider CitrineOS already uses is the usual choice.
- A reverse proxy that terminates TLS.
- Docker with Compose.

The service is one container and a Postgres of its own. Exactly one instance of the service runs; do not scale it.

## Installation next to CitrineOS

1. Download `compose.yml` from the [release](https://github.com/cgiesche/citrineos-billing/releases) you want to run to the host. It is [`deploy/compose.example.yml`](../deploy/compose.example.yml) with the version of that release set.
2. Leave the image at that version. Images are published as `ghcr.io/cgiesche/citrineos-billing` for amd64 and arm64. The tags `latest`, `1` and `1.2` move with every release; do not use them, because an upgrade migrates the database and cannot be undone (see [Upgrading](#upgrading)). To run an unreleased state, build the image from the repository with `docker build --tag citrineos-billing:local .` and name that instead.
3. Find the Docker network of your CitrineOS with `docker network ls` and put its name in place of `citrineos_default`, or set `CITRINEOS_NETWORK`. The service joins that network and reaches Hasura and the OIDC provider by their service names.
4. Create the two clients described under [The login client](#the-login-client) and [The service client for CitrineOS](#the-service-client-for-citrineos).
5. Replace every placeholder in the file: passwords, client secrets, `PUBLIC_URL`, the issuer, the access claim, the Hasura address. [Environment variables](#environment-variables) explains each. The example holds placeholders only.
6. Put the reverse proxy in front; see [TLS](#tls-at-your-reverse-proxy).
7. Start it and wait for the healthcheck:

   ```sh
   docker compose -f compose.yml up -d --wait
   ```

At startup the service checks its configuration and reports one error per missing or malformed value, then applies its database migrations. If it does not come up, read the log (`docker compose logs billing`): logs are structured JSON on stdout. Sync status and sync errors are shown in the web UI.

Secrets in the Compose file are readable by everyone who can read the file. Every secret can instead come from a file, for example a Docker secret: set `NAME_FILE` to the file's path and leave `NAME` unset.

### The health endpoint

`GET /health` needs no session. It answers `200` with `{"status":"ok"}` while the process runs and reaches its database, and `503` with `{"status":"unavailable"}` otherwise. It says nothing else, and nothing about CitrineOS: a CitrineOS that is down stops the sync, not the service. The example Compose file uses it as the healthcheck.

## Installation on another host

CitrineOS on another host works with the same configuration, because the service needs only two addresses of it: the Hasura endpoint (`CITRINEOS_HASURA_URL`) and the OIDC issuer (`OIDC_ISSUER_URL`).

Use the example Compose file with these changes:

- Remove the `citrineos` network from the `billing` service and from `networks`.
- Set `CITRINEOS_HASURA_URL` and `OIDC_ISSUER_URL` to addresses the billing host can reach.

Making Hasura reachable from the other host is your job, and so is protecting that path: use TLS, and do not open Hasura wider than needed.

## Environment variables

The names are also documented in [`.env.example`](../.env.example). A variable marked "secret" also accepts the `_FILE` variant; setting both is an error.

| Variable | Required | Meaning |
| --- | --- | --- |
| `DATABASE_URL` (secret) | yes | Connection to the service's own Postgres, `postgres://user:password@host:port/database`. Never CitrineOS's Postgres server. |
| `PUBLIC_URL` | yes | Where browsers reach the service: scheme, host and optional port, no path. Must be `https://`; `http://` is accepted for `localhost` only, because the session cookie is secure. |
| `OIDC_ISSUER_URL` | yes | The issuer of the OIDC provider, exactly as the provider announces it in its discovery document. Both clients below belong to this issuer. |
| `OIDC_CLIENT_ID` | yes | Client id of the login client. |
| `OIDC_CLIENT_SECRET` (secret) | yes | Its secret. |
| `ACCESS_CLAIM_NAME` | yes | Name of the claim in the ID token that grants access. A dotted name reaches into nested claims, for example `realm_access.roles`. |
| `ACCESS_CLAIM_VALUE` | yes | The value that claim must carry. The claim may be a single value or a list. |
| `CITRINEOS_HASURA_URL` | yes | Hasura GraphQL endpoint of CitrineOS, for example `http://graphql-engine:8080/v1/graphql`. |
| `CITRINEOS_CLIENT_ID` | yes | Client id of the service client the sync reads with. |
| `CITRINEOS_CLIENT_SECRET` (secret) | yes | Its secret. |
| `POLL_INTERVAL_MINUTES` | no | Minutes between two syncs, 1 to 1440. Default 60. |
| `TIME_ZONE` | yes | IANA time zone, for example `Europe/Berlin`. It defines every day boundary and every time printed on a document. **Fixed once the first document is issued**: the service then refuses to start with another value. |
| `JURISDICTION` | yes | The country whose law governs every document. Only `DE` exists. |
| `SMTP_HOST` | no | Mail server. Without the SMTP settings the instance is download-only: documents are downloaded, not emailed. Setting any SMTP variable makes `SMTP_HOST` and `SMTP_FROM` required. |
| `SMTP_PORT` | no | Default 587. |
| `SMTP_USER` | no | |
| `SMTP_PASSWORD` (secret) | no | |
| `SMTP_FROM` | with SMTP | A bare address such as `billing@example.org`. The display name is the Operator's company name. |
| `PORT` | no | Port the process listens on. Default 3000. The example Compose file and its healthcheck assume 3000. |
| `LOG_LEVEL` | no | `fatal`, `error`, `warn`, `info`, `debug`, `trace` or `silent`. Default `info`. |

There is no open mode: without the access claim the service refuses to start.

## The login client

Users log in through your OIDC provider with the Authorization Code flow with PKCE. Nothing in the service is specific to one provider. Create a client with:

- **Type**: confidential (it has a secret), Authorization Code flow, PKCE with `S256`.
- **Redirect URI**: `<PUBLIC_URL>/auth/callback`.
- **Post-logout redirect URI**: `<PUBLIC_URL>/`.
- **Scopes**: `openid profile email`.

Put its id and secret in `OIDC_CLIENT_ID` and `OIDC_CLIENT_SECRET`.

**The access claim.** Only an account whose **ID token** carries the configured value in the configured claim may log in; every other account gets a "no access" page. Decide on a claim, for example a group or a role, make the provider put it into the ID token of this client (check this: a provider may put roles and groups into the access token only unless told otherwise), and give it to the accounts that may use the service. Set `ACCESS_CLAIM_NAME` and `ACCESS_CLAIM_VALUE` to match.

Things to know:

- There is one permission level: every User who can log in can do everything, including Issue.
- The claim is checked at login only. A session lasts 12 hours at most; an account that loses the claim keeps a running session until it ends.
- Browsers are sent to the provider's login page, so the provider must be reachable from the Users' browsers under the issuer it announces. If the service reaches the provider by service name inside the Docker network, that only works when the provider announces that same address as its issuer; otherwise set `OIDC_ISSUER_URL` to the public address.

## The service client for CitrineOS

The sync reads CitrineOS through its Hasura GraphQL API with a client of its own (client-credentials grant), never with a User's token and never through a database connection. Create a second client at the **same issuer**:

- **Type**: confidential, with a service account (client-credentials grant).
- Its access token must carry what CitrineOS's Hasura asks for: **a role Hasura accepts** and **the tenant claim**. Hasura then returns the rows of that tenant only.

Put its id and secret in `CITRINEOS_CLIENT_ID` and `CITRINEOS_CLIENT_SECRET`.

On the CitrineOS 2.1.0 instance this was set up against, with Keycloak as the provider, that meant: the service account holds the client role `user` of the CitrineOS client, and a mapper adds a fixed `tenant_id` claim to its token. Neither CitrineOS, nor its own client, nor the Hasura metadata had to change. Your provider and CitrineOS setup may name these differently.

**The role can write.** The Hasura role CitrineOS ships for this, `user`, is not read-only: it can also change data in CitrineOS. This is an accepted, documented risk. The billing service never writes to CitrineOS: all its access sits in one adapter that contains queries only, and a test fails the build if a mutation appears there. But the restriction lives in the software, not in the credential. Treat the service client's secret like a credential that can change your CitrineOS data.

## TLS at your reverse proxy

The service speaks plain HTTP and does not terminate TLS. Put your reverse proxy in front of it and let the proxy hold the certificate:

- The example Compose file publishes port 3000 on `127.0.0.1` only, for a proxy on the same host. Do not publish it on a public interface.
- `PUBLIC_URL` is the `https://` address the proxy serves. Login redirects are built from it, and the session cookie is only ever sent over HTTPS.
- The proxy forwards every path to the service. Nothing has to be rewritten.

## Backup

Backup is your job; the service makes none.

- **One `pg_dump` of the billing database is a complete backup.** Issued PDFs are stored in the database, so there are no files to back up next to it.

  ```sh
  docker compose -f compose.yml exec -T billing-db pg_dump -U billing -Fc billing > billing.dump
  ```

- **Keep backup rotation short.** When data is purged after its Retention Period it is deleted from the database, but it survives in every backup taken before, until that backup rotates out. The longer you keep backups, the longer purged data exists.
- **Do not restore purged data.** If you restore a backup taken before a Purge, the purged data is back. Purge it again right away.
- **The application does no encryption at rest.** The database, and with it every dump, holds Customer data and issued documents in the clear. Encrypt the disk and the backups yourself if you need that, and protect the dumps like the database.

Test a restore once, into an empty database with the service stopped, before you depend on the backups.

## Upgrading

1. Read the [release notes](https://github.com/cgiesche/citrineos-billing/releases) of the new version, and of every version in between.
2. Take a backup (`pg_dump`, above).
3. Set the new version at `image` in your `compose.yml`, for example `ghcr.io/cgiesche/citrineos-billing:1.2.3` (no `v`), then:

   ```sh
   docker compose -f compose.yml pull
   docker compose -f compose.yml up -d --wait
   ```

Database migrations are applied automatically at startup. There is no downgrade: a database migrated by a newer version is not meant to run under an older one. To go back, restore the backup taken before the upgrade, and note what "Do not restore purged data" says above.

**Upgrading CitrineOS** is the riskier upgrade. Its GraphQL schema has no stability promise, and only CitrineOS 2.1.0 is tested. At startup and before each sync the service checks that every table and field it reads exists. If not, the sync stops with a clear message in the UI, and the rest of the application keeps working on the data it has already copied, until a version of the service that supports the new schema is installed. Nothing is refused by version number alone.

## Tested CitrineOS version

Exactly one: **CitrineOS 2.1.0** (`citrineos-core` tag `v2.1.0`). The adapter is tested against recorded answers of that release. Other versions may work, but nothing says so until they are tested and named here.

## Before the first real document

**Issue is irreversible.** The first real Issue fixes the Jurisdiction and the time zone of the instance, uses up a document number and starts a Retention Period. An issued document is never edited or deleted; an Invoice can only be corrected by a Cancellation Invoice and a new Invoice.

Therefore the rule for first real use:

- **Do not issue a real Invoice with a build that is not complete for Invoices.** Complete means: the sync operation, attribution of Transactions, Held Transactions, Tariffs, master data and the complete Invoice layout, the Jurisdiction, the Price Kind, Draft behaviour, the invoicing run, the Cancellation Invoice and payment status are all there, and the English documents exist next to the German ones.
- **Do not issue a real Charging Receipt before Withdrawal exists.**
- Run every build that lacks any of this **against a test instance only**: a separate database, and documents that go to nobody.

No switch enforces this. The software lets you issue with any build; it is on you not to. The [README](../README.md#status) says what the current build contains and what is still open.

## Changing Station data in CitrineOS

Name (the connection name), the EVSE IDs, and the name and address of the Location can be changed in CitrineOS at any time. The next sync takes the change over, by default within an hour.

- Documents issued from then on show the new data, also for earlier Transactions that are on no issued document yet.
- Issued documents never change, and nothing is reported on them.
- Enter the EVSE ID of each charge point in its public form, such as `DE*821*E4050*1`, to have it printed on the lines. Without one, a Station with several charge points is printed with their number.
- A Station that charges two vehicles at once needs two EVSEs in CitrineOS, each with its own connector. Two connectors under one EVSE are taken for one charge point.
- If a Station, EVSE or Location is deleted, Transactions already synced keep its last known data for later documents.

## Calibration law is your responsibility

**Compliance with calibration law (in Germany: MessEG, MessEV) is the Operator's responsibility, not the system's.**

- The system never keeps a Transaction off a document, and never changes a price, because of how a Station measures.
- The system is **not a calibration-law-compliant billing chain**, also not for a Station that does sign its measurement records. It does not handle signed records and has no verification tool.
- Whether billing by kWh is lawful for a given Station and Customer is your question to settle, if need be with the calibration authority. The research behind this project found that calibration law covers any billing by kWh outside purely private use, and that no source accepts unsigned OCPP readings for invoicing changing users. It found no source that addresses the small constellation of a few known Customers and a Station with a MID meter and unsigned readings.
- Invoices and Charging Receipts follow the same rule. The system does not judge whether the authorities' relief for the reimbursement of home charging applies to a receipt-only Assignment.
- The Metering Statement you record for a Station is your own declaration. The system neither checks it nor acts on it, beyond one warning and the wording of the disclosure text on the document. No text on any document claims conformity with calibration law.

## What the system does not do

- **OCPP 2.0.1 is verified against a simulator only**; OCPP 1.6 is verified against a real Station. For a real OCPP 2.0.1 Station, compare its first Transactions with the Station's own display before you issue documents for them. There is no switch or warning for this in the UI.
- **Whether a tax office accepts a Charging Receipt is unverified.** A Charging Receipt produced by software that the user's own household runs may be accepted as charging data, or treated as a self-made statement.
- **The Hasura role the service uses can write.** Read-only is enforced in the service's adapter only; see [The service client for CitrineOS](#the-service-client-for-citrineos).
- **CitrineOS's GraphQL schema has no stability promise.** An upgrade of CitrineOS can stop the sync until the service is updated; see [Upgrading](#upgrading).
- **An emailed document is "handed to the mail server".** Whether it was received is never known.
- **Issue is irreversible**, and no switch keeps an incomplete build from issuing; see [Before the first real document](#before-the-first-real-document).
- **Calibration law** is not covered; see above.
- **No metrics and no tracing.** The service offers the health endpoint, JSON logs and the sync status in the UI.
- **No backups and no encryption at rest**; see [Backup](#backup).

Once more: the legal content of the system and of this guide is not legal or tax advice, and is to be confirmed with a tax advisor.
