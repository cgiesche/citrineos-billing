# Fixture capture

The CitrineOS adapter is tested against recorded answers of a real CitrineOS, one set per tested CitrineOS version (spec sections 15.5 and 16). This folder makes the recordings.

```sh
pnpm capture:fixtures
```

Needs Docker and nothing else. The command

1. starts the test CitrineOS of [`2.1.0/docker-compose.yml`](2.1.0/docker-compose.yml): the CitrineOS server image of release 2.1.0, its Postgres and message broker, and Hasura with the metadata taken out of that server image;
2. creates a Location and two Authorizations in it, the way an Operator would before any Transaction;
3. lets two simulated Stations, one of OCPP 1.6 and one of OCPP 2.0.1, play the cases of [`scenarios.ts`](scenarios.ts);
4. asks Hasura as the role `user` of the tenant, which is what the billing service's token carries, and writes the introspection result and the responses to `test/fixtures/citrineos/2.1.0`;
5. removes the stack with its data.

`pnpm capture:fixtures --keep` skips the last step; Hasura then answers on port 18090 with the admin secret from the Compose file. `CAPTURE_OCPP_PORT` and `CAPTURE_HASURA_PORT` move the two ports the stack opens on the loopback interface.

A new capture differs from the last one in every time, because the Stations stamp their messages relative to the moment of the capture and CitrineOS adds its own times. The log of OCPP messages can also differ in the order and ids of neighbouring rows, since CitrineOS writes it concurrently. Nothing else changes. CitrineOS's log of OCPP messages now and then misses a row; the capture notices, writes nothing and asks to be run again.

What the recordings show about CitrineOS is written down in [`docs/findings/citrineos-2.1.0-fixture-capture.md`](../../docs/findings/citrineos-2.1.0-fixture-capture.md). `fixtures.test.ts` confirms that every case is in the fixtures.

## The adapter against a live CitrineOS

The adapter's contract tests run against the fixtures. `live.test.ts` holds the same contract for a live stack: the schema check finds every table and field the adapter reads, and the snapshot query is answered in the shape the adapter expects, with the Transactions, Authorizations and Stations of the scenarios. It is run by hand, against the test CitrineOS of the capture, and skipped by `pnpm test`:

```sh
pnpm capture:fixtures --keep
LIVE_HASURA_URL=http://127.0.0.1:18090/v1/graphql pnpm test:live
docker compose -f test/citrineos/2.1.0/docker-compose.yml down --volumes
git checkout test/fixtures    # unless the new recordings are wanted
```

It asks Hasura the way the capture does, as the role `user` of tenant 1 with the admin secret of the Compose file. `LIVE_HASURA_ADMIN_SECRET` and `LIVE_HASURA_TENANT_ID` change the two for another test stack. It only reads. It is not meant for an Operator's instance: the expected Transactions are those of `scenarios.ts`.

## The fixtures

Each file holds the query sent and Hasura's answer. The queries ask for every column the role can read, so the fixtures do not anticipate what the adapter will select.

| File | Content |
| --- | --- |
| `introspection.json` | The full schema, on one line |
| `transactions.json` | Transactions with their start and stop records, events and meter values |
| `authorizations.json` | Authorizations with `additionalInfo` |
| `stations.json` | Stations with their EVSEs and connectors |
| `locations.json` | Locations |
| `records-without-transaction.json` | Start records, stop records and meter values that belong to no Transaction; empty, which is the finding |
| `ocpp-messages.json` | CitrineOS's log of the OCPP messages, the only place that holds the token of a Transaction without an Authorization |

Everything in them is invented in `scenarios.ts`. No fixture comes from a live CitrineOS.

## The station simulator

The Stations are played by [`station-simulator.ts`](station-simulator.ts), a scripted OCPP client of about a hundred lines on Node's built-in WebSocket. It sends the calls a scenario lists and has no behaviour of its own.

It was chosen over EVerest, the charging station software CitrineOS itself suggests for testing, and over the ready-made simulators, for three reasons:

- **The capture needs a Station that misbehaves.** A Transaction started with a token CitrineOS has just refused is the case UA-1 asks for. Real station software does not start then, and bringing it to do so means working against its configuration. A script just sends the message.
- **It is repeatable by one command.** The script sets every timestamp and meter reading itself, so a few hours of charging are recorded in seconds and each capture yields the same data apart from the times. A simulator that charges in real time, driven through its own UI, gives neither.
- **It adds nothing to maintain.** No further image to pull and pin, no dependency, one protocol version per connection.

What this gives up: the messages are what the OCPP specifications say a Station sends, not what one particular Station sends. The capture is there to show where CitrineOS puts the data, and for that the difference does not matter. Checking a real OCPP 2.0.1 Station stays with the Operator (spec section 18).

## Another CitrineOS version

Copy the Compose folder under the new version number, change its two image tags and its project name, set `CITRINEOS_VERSION` in `capture.ts`, capture, and add the version to spec section 15.5 and to the first test of `fixtures.test.ts`. Fixtures of versions already recorded are not touched.
