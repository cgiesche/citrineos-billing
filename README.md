# CitrineOS Billing

An external billing extension for a [CitrineOS](https://citrineos.github.io/) charging station management system: it turns charging transactions into customer-facing billing documents.

The specification is [`docs/spec.md`](docs/spec.md), the vocabulary [`CONTEXT.md`](CONTEXT.md), the hard-to-reverse decisions [`docs/adr/`](docs/adr/). The software is being built. The first runnable slice is there: a sync by a button, a Customer, an invoiced Assignment, a Price Version of the default Tariff, an Invoice Draft with its preview, Issue and the stored PDF, in German.

**Run this build against a test instance only.** Issue is irreversible: it uses up an Invoice number and fixes the time zone of the instance, and this build is not complete for Invoices yet ([spec section 18](docs/spec.md#18-other-limitations-the-documentation-states)).

## Development

Needs Node.js 26, pnpm and Docker (the integration tests start a Postgres through Testcontainers).

```sh
pnpm install
pnpm lint          # Biome
pnpm typecheck
pnpm test          # unit and integration tests
pnpm build         # the web UI, into dist/web
pnpm test:e2e      # builds the web UI, then the main flow in a browser (Playwright)
```

`pnpm test:e2e` needs Playwright's Chromium once: `pnpm exec playwright install chromium`. It runs the main flow at desktop and at phone width against the built application with a Postgres from Testcontainers, the fake OIDC provider and the recorded fixtures; CI runs it on every pull request.

`pnpm dev:stack` runs the built application on a throwaway Postgres with a fake OIDC provider at <http://localhost:3000>; every login is answered for one fictional account, and "Jetzt synchronisieren" copies the recorded fixtures of CitrineOS 2.1.0 instead of reading a CitrineOS. Start it with `NO_ACCESS=1` to see the "no access" page. Run `pnpm build` first, and restart it after building again.

To run against a real provider and database, copy [`.env.example`](.env.example) to `.env`, fill it in and run `pnpm dev:server`; `pnpm dev:web` puts the Vite dev server in front of it (set `PUBLIC_URL` to the Vite address).

## Layout

- `src/server`: the one Node.js process (Fastify, tRPC, Drizzle). Node runs the TypeScript sources directly.
  - `citrineos`: the adapter, the only code that talks to CitrineOS. It holds GraphQL queries only; a test fails the build otherwise.
  - `billing`: the billing rules that need no database (days, quantities, rounding, VAT, which Transactions a Draft holds).
  - `jurisdiction/germany.ts`: every German rule, value and document text, in one module.
  - `invoicing`, `documents`, `sync`: Drafts and Issue, the pdfmake layout of the Invoice, the copy from CitrineOS.
- `src/web`: the React single-page app (Vite, Tailwind CSS, shadcn/ui), served by the same process.
- `src/shared/i18n`: one typed message catalogue per language.
- `migrations`: SQL migrations, applied at startup. After changing `src/server/db/schema.ts`, run `pnpm db:generate`.
- `test/support`: the fake OIDC provider, the fake Hasura that answers from the CitrineOS fixtures, and the test harness; `test/integration`: tests against a real Postgres.
- `test/citrineos`: the test CitrineOS and the station simulator that record the adapter's fixtures into `test/fixtures/citrineos`, one folder per tested CitrineOS version. `pnpm capture:fixtures` re-records them; see [`test/citrineos/README.md`](test/citrineos/README.md).

## Installation and operation

The [Operator guide](docs/operator-guide.md) covers installation from the example Compose file [`deploy/compose.example.yml`](deploy/compose.example.yml), every environment variable, the two OIDC clients, TLS, backup and upgrading, and what the system does not do. Compliance with calibration law is the Operator's responsibility, and the legal content of the system is not legal or tax advice.

The environment variables are also documented in [`.env.example`](.env.example). The service validates them at startup and reports one error per missing or malformed value. `GET /health` serves the Compose healthcheck.

`pnpm test:compose` builds the image, starts the example Compose file next to stand-ins for CitrineOS and waits for the healthcheck; CI runs it on every pull request.
