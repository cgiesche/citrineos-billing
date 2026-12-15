-- Written by hand: the Customer of a Charging Receipt is not always the one it
-- is addressed to (ADR 0012). PostgreSQL carries the rename into the state check.
ALTER TABLE "charging_receipts" RENAME COLUMN "recipient" TO "customer";
