# Findings of the fixture capture: CitrineOS 2.1.0

What the test CitrineOS (release 2.1.0, `citrineos-core` tag `v2.1.0`) stored when the simulated Stations charged, as read through its Hasura with the role `user`. The recordings are in [`test/fixtures/citrineos/2.1.0`](../../test/fixtures/citrineos/2.1.0); how they are made is in [`test/citrineos/README.md`](../../test/citrineos/README.md). This note answers the two unverified assumptions of [spec section 19.1](../spec.md#191-ingestion) that the capture was to check, and lists what else the adapter work should know.

A simulator shows where CitrineOS puts what a Station sends. It does not show what a real Station sends.

## UA-1: a start with a token unknown to CitrineOS

**The assumption holds in part. For OCPP 2.0.1 the decided behaviour holds: an Unassigned Transaction that can only be dismissed. For OCPP 1.6 there is no Transaction to apply it to; that question is with the Operator (see below).**

It depends on the protocol.

- **OCPP 2.0.1: the Transaction is stored without an Authorization link.** CitrineOS answers the `TransactionEvent` with the status `Unknown` and stores the Transaction all the same: `Transactions.authorizationId` is `null`, everything else (times, meter values, `totalKwh`, the end) is filled as for a known token.
- **The token is on no record of that Transaction.** `TransactionEvents.idTokenValue` and `idTokenType` are `null` on its events, although the Station sent the token. CitrineOS fills these two fields from the Authorization it found, not from the message: on a Transaction with a known token they are filled, on the `Started` and `Ended` events.
- **The token is readable in one place only: CitrineOS's log of OCPP messages**, the table `OCPPMessages`. The `TransactionEvent` message of the Station (`origin: "cs"`, `action: "TransactionEvent"`) holds it at `payload.idToken.idToken`, and `payload.transactionInfo.transactionId` together with `stationId` leads to the Transaction. `raw` is the message as the Station sent it; `payload` and `message` are CitrineOS's reading of it, with defaults added. This is a log. The CitrineOS source partitions it by week; how long a CitrineOS keeps it was not examined. It is also not complete: while the capture was being built, one run in six lacked a row (an answer of CitrineOS, not a message of a Station). Whoever reads the token from it must cope with the entry not being there. The adapter reads it for exactly this, as spec section 3.3 now says: only when a Transaction without an Authorization is there, and a token once copied stays when the log has lost it.
- **OCPP 1.6: no Transaction is stored at all.** CitrineOS answers the `StartTransaction` with the status `Invalid` and the transaction id `0` and creates nothing. The meter values and the stop the Station sends afterwards for that id are answered and leave no row either (`records-without-transaction.json` is empty). The energy delivered after such a start never reaches billing; only the log of OCPP messages shows that it happened. A Station that obeys the refusal does not deliver energy, so this needs a Station that starts regardless, for example from a local list CitrineOS no longer agrees with. What billing should do about it is asked in [OCPP 1.6 starts with a token unknown to CitrineOS leave no Transaction](https://github.com/cgiesche/citrineos-billing/issues/69).
- `StartTransactions.idTokenDatabaseId` is `null` and `StopTransactions.idTokenValue` is `null` also for a known token. For OCPP 1.6 the only link from a Transaction to its Authorization is `Transactions.authorizationId`.

## UA-2: the meter readings of an OCPP 2.0.1 Transaction

**The assumption holds. The energy register values are reachable through Hasura, so nothing goes back to the Operator.**

- An OCPP 2.0.1 Transaction has no start and no stop record (`StartTransaction` and `StopTransaction` are `null`). It has `TransactionEvents`, one per message of the Station.
- The register values are rows of `MeterValues`, reachable from the Transaction (`Transactions.MeterValues`, through `transactionDatabaseId`) and from the event that carried them (`transactionEventId`).
- Each row holds the Station's timestamp and `sampledValue`, a list of the form `{"value": 820000, "context": "Transaction.Begin", "measurand": "Energy.Active.Import.Register", "unitOfMeasure": {"unit": "Wh", "multiplier": 0}}`. `value` is a number in the unit the Station sent; CitrineOS adds `multiplier: 0` where the Station sent none.
- The first and last energy register value by timestamp are the start and end readings. In the fixtures they carry the contexts `Transaction.Begin` and `Transaction.End` because the simulator sent them so; whether a real Station does is the Station's matter.
- `Transactions.meterStart` (in kWh) and `totalKwh` are filled from these values, also while the Transaction is running.

## What else the capture showed

- **OCPP 1.6 meter values do not hold the start and stop readings.** `MeterValues` of an OCPP 1.6 Transaction are the periodic samples only; the readings are `StartTransaction.meterStart` and `StopTransaction.meterStop` in Wh, as on the live instance.
- **A running Transaction** has `isActive: true`, `endTime: null`, `stoppedReason: null`, and already a `totalKwh` that follows the latest meter value. `totalKwh` can carry floating-point noise (`1.6000000000000227`).
- **CitrineOS ends a running Transaction itself** when another one starts at the same EVSE. This is read from the CitrineOS source and was not provoked; the capture starts its running Transactions last because of it.
- **A Station of OCPP 2.0.1 has no meter serial number** from its `BootNotification`: the message has no such field, and `ChargingStations.meterSerialNumber` stays `null` unless the Operator enters it in CitrineOS.
- **A Station is created by its first connection** on the websocket server that accepts unknown Stations. It has no Location until one is set; this was seen while building the capture and is not in the fixtures. The capture puts both Stations at the Location before the first Transaction, and every Transaction carries that Location in `locationId`.
- **Without a CitrineOS tariff**, `Transactions.tariffId` is `null`; `totalCost` is `0` on the finished OCPP 1.6 Transaction and `null` on the others. Billing uses neither.
- **An Authorization without a name** has `additionalInfo: null`, not an empty list.
- **Connectors differ by protocol**: `Connectors.connectorId` is filled for OCPP 1.6 and `null` for OCPP 2.0.1, where `evseTypeConnectorId` holds the number instead. `TransactionEvents.evseId` is `null`.
- **The schema the role `user` sees** has 152 query fields and 126 mutation fields. The check of the live instance counted 126 mutation fields as well.

## What the capture does not show

- What a real OCPP 2.0.1 Station sends (spec section 18).
- A Transaction that was interrupted, went offline, or lost its stop.
- Signed meter values.
- How the test CitrineOS's Hasura differs from one behind an identity provider: the capture asks with Hasura's admin secret as the role `user` of tenant 1, not with a token.
