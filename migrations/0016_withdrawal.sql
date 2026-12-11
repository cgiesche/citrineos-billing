ALTER TABLE "charging_receipts" ADD COLUMN "replaces_charging_receipt_id" uuid;--> statement-breakpoint
ALTER TABLE "charging_receipts" ADD COLUMN "withdrawn_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "charging_receipts" ADD COLUMN "withdrawn_by" uuid;--> statement-breakpoint
ALTER TABLE "charging_receipts" ADD COLUMN "withdrawal_reason" text;--> statement-breakpoint
ALTER TABLE "charging_receipts" ADD CONSTRAINT "charging_receipts_replaces_charging_receipt_id_charging_receipts_id_fk" FOREIGN KEY ("replaces_charging_receipt_id") REFERENCES "public"."charging_receipts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charging_receipts" ADD CONSTRAINT "charging_receipts_withdrawn_by_users_id_fk" FOREIGN KEY ("withdrawn_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charging_receipts" ADD CONSTRAINT "charging_receipts_replaces_charging_receipt_id_unique" UNIQUE("replaces_charging_receipt_id");--> statement-breakpoint
ALTER TABLE "charging_receipts" ADD CONSTRAINT "charging_receipts_withdrawal_check" CHECK (num_nonnulls("charging_receipts"."withdrawn_at", "charging_receipts"."withdrawn_by", "charging_receipts"."withdrawal_reason") IN (0, 3)
        AND ("charging_receipts"."withdrawal_reason" IS NULL OR btrim("charging_receipts"."withdrawal_reason") <> '')
        AND ("charging_receipts"."state" = 'issued' OR num_nonnulls("charging_receipts"."withdrawn_at", "charging_receipts"."replaces_charging_receipt_id") = 0)
        AND "charging_receipts"."replaces_charging_receipt_id" <> "charging_receipts"."id");--> statement-breakpoint
-- What follows is written by hand: Drizzle does not describe triggers.

-- An issued Charging Receipt and its stored PDF are never changed or deleted,
-- but for one thing: the record of its Withdrawal is added, once and for good
-- (spec sections 2.10 and 5.6, ADR 0006). A replacement names, from its Issue
-- on, a withdrawn Charging Receipt of its Assignment and Receipt Period.
CREATE OR REPLACE FUNCTION charging_receipts_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	kept charging_receipts;
BEGIN
	IF TG_OP = 'INSERT' THEN
		IF NEW.state = 'issued' THEN
			RAISE EXCEPTION 'a Charging Receipt is issued from a Draft' USING ERRCODE = 'restrict_violation';
		END IF;
		IF NOT EXISTS (
			SELECT FROM assignments WHERE id = NEW.assignment_id AND billing_mode = 'receiptOnly'
		) THEN
			RAISE EXCEPTION 'a Charging Receipt covers a receipt-only Assignment' USING ERRCODE = 'restrict_violation';
		END IF;
		RETURN NEW;
	END IF;
	IF OLD.state = 'issued' THEN
		IF TG_OP = 'UPDATE' AND OLD.withdrawn_at IS NULL AND NEW.withdrawn_at IS NOT NULL THEN
			kept := OLD;
			kept.withdrawn_at := NEW.withdrawn_at;
			kept.withdrawn_by := NEW.withdrawn_by;
			kept.withdrawal_reason := NEW.withdrawal_reason;
			IF kept IS NOT DISTINCT FROM NEW THEN
				RETURN NEW;
			END IF;
		END IF;
		RAISE EXCEPTION 'an issued Charging Receipt cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	IF TG_OP = 'DELETE' THEN
		RETURN OLD;
	END IF;
	IF NEW.assignment_id IS DISTINCT FROM OLD.assignment_id THEN
		RAISE EXCEPTION 'the Assignment of a Charging Receipt cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	IF NEW.state = 'issued' THEN
		IF NOT EXISTS (SELECT FROM charging_receipt_lines WHERE charging_receipt_id = NEW.id) THEN
			RAISE EXCEPTION 'a Charging Receipt without lines cannot be issued' USING ERRCODE = 'restrict_violation';
		END IF;
		IF EXISTS (
			SELECT FROM charging_receipt_lines WHERE charging_receipt_id = NEW.id AND num_nulls(
				position, started_at, station_name, label, meter_start_wh, meter_stop_wh, quantity,
				unit_code
			) > 0
		) THEN
			RAISE EXCEPTION 'a Charging Receipt cannot be issued before every line is frozen' USING ERRCODE = 'restrict_violation';
		END IF;
		IF NEW.replaces_charging_receipt_id IS NOT NULL AND NOT EXISTS (
			SELECT FROM charging_receipts
			WHERE id = NEW.replaces_charging_receipt_id AND withdrawn_at IS NOT NULL
				AND assignment_id = NEW.assignment_id
				AND period_from = NEW.period_from AND period_to = NEW.period_to
		) THEN
			RAISE EXCEPTION 'a Charging Receipt replaces a withdrawn one of its Assignment and Receipt Period' USING ERRCODE = 'restrict_violation';
		END IF;
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
-- The lines of an issued Charging Receipt are never changed, removed or added
-- to, but for one thing: a line is released, once and for good, when its
-- Charging Receipt is withdrawn. No other line is ever released.
CREATE OR REPLACE FUNCTION charging_receipt_lines_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	kept charging_receipt_lines;
BEGIN
	-- Waits for an Issue that is under way, so that no line slips onto the Charging Receipt beside it.
	PERFORM FROM charging_receipts WHERE
		(TG_OP <> 'INSERT' AND id = OLD.charging_receipt_id) OR (TG_OP <> 'DELETE' AND id = NEW.charging_receipt_id)
		FOR SHARE;
	IF TG_OP = 'UPDATE' AND NEW.released AND NOT OLD.released THEN
		kept := OLD;
		kept.released := true;
		IF kept IS DISTINCT FROM NEW OR NOT EXISTS (
			SELECT FROM charging_receipts
			WHERE id = OLD.charging_receipt_id AND state = 'issued' AND withdrawn_at IS NOT NULL
		) THEN
			RAISE EXCEPTION 'a line is released only by the Withdrawal of its Charging Receipt' USING ERRCODE = 'restrict_violation';
		END IF;
		RETURN NEW;
	END IF;
	IF EXISTS (
		SELECT FROM charging_receipts WHERE state = 'issued' AND (
			(TG_OP <> 'INSERT' AND id = OLD.charging_receipt_id) OR (TG_OP <> 'DELETE' AND id = NEW.charging_receipt_id)
		)
	) THEN
		RAISE EXCEPTION 'the lines of an issued Charging Receipt cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	IF TG_OP = 'DELETE' THEN
		RETURN OLD;
	END IF;
	IF NEW.released THEN
		RAISE EXCEPTION 'a line is released only by the Withdrawal of its Charging Receipt' USING ERRCODE = 'restrict_violation';
	END IF;
	RETURN NEW;
END $$;
