# CitrineOS Billing

An external billing extension for a [CitrineOS](https://citrineos.github.io/) charging station management system: it turns charging transactions into customer-facing billing documents.

The specification is [`docs/spec.md`](docs/spec.md), the vocabulary [`CONTEXT.md`](CONTEXT.md), the hard-to-reverse decisions [`docs/adr/`](docs/adr/). The software is being built; it issues no documents yet.

## Development

Needs Node.js 26, pnpm and Docker (the integration tests start a Postgres through Testcontainers).

```sh
pnpm install
pnpm lint          # Biome
pnpm typecheck
pnpm test          # unit and integration tests
pnpm build         # the web UI, into dist/web
```

`pnpm dev:stack` runs the built application on a throwaway Postgres with a fake OIDC provider at <http://localhost:3000>; every login is answered for one fictional account. Start it with `NO_ACCESS=1` to see the "no access" page.

To run against a real provider and database, copy [`.env.example`](.env.example) to `.env`, fill it in and run `pnpm dev:server`; `pnpm dev:web` puts the Vite dev server in front of it (set `PUBLIC_URL` to the Vite address).

## Layout

- `src/server`: the one Node.js process (Fastify, tRPC, Drizzle). Node runs the TypeScript sources directly.
- `src/web`: the React single-page app (Vite, Tailwind CSS, shadcn/ui), served by the same process.
- `src/shared/i18n`: one typed message catalogue per language.
- `migrations`: SQL migrations, applied at startup. After changing `src/server/db/schema.ts`, run `pnpm db:generate`.
- `test/support`: the fake OIDC provider, the test harness and the loader of the CitrineOS fixtures; `test/integration`: tests against a real Postgres.
- `test/citrineos`: the test CitrineOS and the station simulator that record the adapter's fixtures into `test/fixtures/citrineos`, one folder per tested CitrineOS version. `pnpm capture:fixtures` re-records them; see [`test/citrineos/README.md`](test/citrineos/README.md).

## Configuration

Environment variables, documented in [`.env.example`](.env.example). The service validates them at startup and reports one error per missing or malformed value.
