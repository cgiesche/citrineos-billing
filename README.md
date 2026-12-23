# CitrineOS Billing

Turn the charging transactions of your [CitrineOS](https://citrineos.github.io/) into invoices and charging receipts.

CitrineOS Billing is a self-hosted web application that runs next to your CitrineOS. It copies finished transactions, assigns them to your customers by their charging cards, prices them, and produces PDF documents that you review, issue and send. It is made for operators who bill a known set of customers: tenants, employees, neighbours, company-car drivers.

![The overview: what needs attention, and the documents issued last](docs/images/overview.png)

[Features](#features) · [Status](#status) · [Try it](#try-it) · [Installation](#installation) · [First steps](#first-steps) · [Documentation](#documentation)

## Features

**Customers and charging cards**
- Assign a card to a customer for a period, and exempt cards you do not bill, such as your own.
- Cards that charged without being assigned are listed, so no transaction is forgotten.
- Transactions with doubtful meter readings are held back until you decide.

**Prices**
- Several tariffs, with gross or net prices per kWh and an optional flat fee.
- Prices change from a day on; earlier transactions keep the price of their day.

**Invoices**
- One run per month: check, create the drafts, review each with its preview, issue, send.
- German invoices with consecutive numbers, VAT or the small-business rule (Kleinunternehmer, § 19 UStG), bank details and a QR code for payment.
- Cancellation invoices, and a payment status you set by hand.

**Charging receipts** (Ladebelege)
- For customers who do not pay you but claim the energy from someone else, typically company-car drivers from their employer.
- Valued by the household electricity price or the German flat rate (Strompreispauschale), or stating quantities only.

**Sending, bookkeeping and data protection**
- Send documents by email through your mail server, or download them.
- Export a period for the tax advisor: CSV tables with all original PDFs.
- Export the data of one customer, and purge data once its retention period has ended.

**Everyday use**
- On desktop and phone, in German and English. Documents are in German or English, per customer.
- Login through your own OpenID Connect provider, for example Keycloak.
- CitrineOS is only ever read, never changed.

| Review and issue drafts | Find any document |
| --- | --- |
| ![The invoicing run with its drafts](docs/images/invoicing-run.png) | ![The list of documents with its filters](docs/images/documents.png) |

| Invoice | Charging receipt | On the phone |
| --- | --- | --- |
| ![An invoice as PDF](docs/images/invoice.png) | ![A charging receipt as PDF](docs/images/charging-receipt.png) | ![The overview on a phone](docs/images/phone.png) |

All names and data in the pictures are fictional.

### What it does not do

- No e-invoices (ZUGFeRD, XRechnung), no DATEV export, no payment collection or dunning.
- No login for customers, and one operator per installation.
- Germany is the only country whose rules are built in.
- It is not a billing chain that complies with calibration law (Eichrecht). Whether you may bill by kWh with your stations is [your responsibility](docs/operator-guide.md#calibration-law-is-your-responsibility).

## Status

All features planned for the first version are built. There is no release yet. Still open:

- The image is not published; you build it yourself ([#65](https://github.com/cgiesche/citrineos-billing/issues/65)).
- The manual check against a live CitrineOS is not done ([#66](https://github.com/cgiesche/citrineos-billing/issues/66)).
- The wording of the legal texts on the documents is not confirmed ([#67](https://github.com/cgiesche/citrineos-billing/issues/67)).

**Start with a test instance.** Issuing a document cannot be undone: it uses up a number and fixes the time zone of the installation. Read [Before the first real document](docs/operator-guide.md#before-the-first-real-document) first. Nothing here is legal or tax advice; confirm the documents with your tax advisor.

## Try it

You can look at the application without a CitrineOS or a login provider. You need Git, Docker, Node.js 26 and pnpm:

```sh
git clone https://github.com/cgiesche/citrineos-billing.git
cd citrineos-billing
pnpm install
pnpm build
pnpm dev:stack
```

Open <http://localhost:3000>. You are logged in as a fictional user, and "Sync now" copies a few recorded transactions. Stop it with Ctrl+C; everything you entered is then gone.

## Installation

You need:

- CitrineOS **2.1.0**, the one tested version, with its Hasura endpoint reachable from the service
- an OpenID Connect provider on which you can create two clients
- Docker with Compose
- a reverse proxy that terminates TLS

These are the steps for a CitrineOS on the same Docker host. The [Operator guide](docs/operator-guide.md#installation-next-to-citrineos) explains each, and also covers a CitrineOS on [another host](docs/operator-guide.md#installation-on-another-host).

1. Build the image and copy the example Compose file:

   ```sh
   git clone https://github.com/cgiesche/citrineos-billing.git
   cd citrineos-billing
   docker build --tag citrineos-billing:local .
   mkdir ../billing
   cp deploy/compose.example.yml ../billing/compose.yml
   cd ../billing
   ```

2. Create two clients at your OpenID Connect provider: [one for the login](docs/operator-guide.md#the-login-client) of your users, and [one for reading CitrineOS](docs/operator-guide.md#the-service-client-for-citrineos).

3. Edit `compose.yml`. Set the image to `citrineos-billing:local`, and replace every placeholder:

   | Setting | What to enter |
   | --- | --- |
   | `POSTGRES_PASSWORD`, `DATABASE_URL` | a password of your own, the same in both |
   | `PUBLIC_URL` | the `https://` address your users open |
   | `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | your provider and the login client |
   | `ACCESS_CLAIM_NAME`, `ACCESS_CLAIM_VALUE` | the group or role that may use the application |
   | `CITRINEOS_HASURA_URL`, `CITRINEOS_CLIENT_ID`, `CITRINEOS_CLIENT_SECRET` | the Hasura endpoint and the client for reading |
   | `TIME_ZONE` | for example `Europe/Berlin`; fixed once the first document is issued |
   | `networks.citrineos.name` | the Docker network of your CitrineOS (`docker network ls`) |

   To send documents by email, add the `SMTP_*` settings. [All settings](docs/operator-guide.md#environment-variables) are in the guide.

4. Start it:

   ```sh
   docker compose -f compose.yml up -d --wait
   ```

   If it does not come up, `docker compose -f compose.yml logs billing` names every missing or malformed setting.

5. Point your [reverse proxy](docs/operator-guide.md#tls-at-your-reverse-proxy) at `127.0.0.1:3000` and open your `PUBLIC_URL`.

Then set up a [backup](docs/operator-guide.md#backup): one `pg_dump` holds everything, the PDFs included.

## First steps

1. **Settings → Company**: enter your name, address, tax number and bank details.
2. **Settings → Tax and values**: check whether you charge VAT or use the small-business rule.
3. **Tariffs**: enter a price for the default tariff, valid from the day of the first transaction you want to bill.
4. **Sync now**: copies the finished transactions. After that it happens every hour by itself.
5. **Customers**: create a customer and assign their charging card.
6. **Invoicing run**: choose the month, look through the drafts and issue them.
7. **Documents**: find, send and download what was issued, and mark invoices as paid.

## Documentation

- [Operator guide](docs/operator-guide.md): installation, all settings, backup, upgrading, limits
- [Vocabulary](CONTEXT.md): what the terms in the application mean
- [Development](docs/development.md): build, test and change the software
- [Specification](docs/spec.md) and [decisions](docs/adr/)

Questions and bugs: [GitHub Issues](https://github.com/cgiesche/citrineos-billing/issues).

## License

[MIT](LICENSE)
