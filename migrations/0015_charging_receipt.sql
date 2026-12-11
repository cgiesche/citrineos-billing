CREATE TYPE "public"."charging_receipt_state" AS ENUM('draft', 'issued');--> statement-breakpoint
CREATE TABLE "charging_receipt_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"charging_receipt_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"released" boolean DEFAULT false NOT NULL,
	"position" integer,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"station_name" text,
	"label" text,
	"meter_start_wh" integer,
	"meter_stop_wh" integer,
	"quantity" numeric(12, 3),
	"unit_code" text,
	"unit_price" numeric(10, 4),
	"amount_cents" integer,
	CONSTRAINT "charging_receipt_lines_amount_check" CHECK (("charging_receipt_lines"."unit_price" IS NULL) = ("charging_receipt_lines"."amount_cents" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "charging_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid NOT NULL,
	"state" charging_receipt_state DEFAULT 'draft' NOT NULL,
	"period_from" date NOT NULL,
	"period_to" date NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"number" text,
	"issued_on" date,
	"issued_at" timestamp with time zone,
	"issued_by" uuid,
	"jurisdiction" text,
	"time_zone" text,
	"currency" text,
	"language" text,
	"issuer" jsonb,
	"logo_id" uuid,
	"recipient" jsonb,
	"vehicle_reference" text,
	"employer_name" text,
	"employer_address" text,
	"cost_basis" jsonb,
	"stations" jsonb,
	"total_cents" integer,
	"overrides_used" jsonb,
	"pdf" "bytea",
	"pdf_sha256" text,
	CONSTRAINT "charging_receipts_number_unique" UNIQUE("number"),
	CONSTRAINT "charging_receipts_period_check" CHECK ("charging_receipts"."period_to" >= "charging_receipts"."period_from"),
	CONSTRAINT "charging_receipts_language_check" CHECK ("charging_receipts"."language" IN ('de', 'en')),
	CONSTRAINT "charging_receipts_state_check" CHECK (CASE "charging_receipts"."state"
        WHEN 'draft' THEN num_nonnulls("charging_receipts"."number", "charging_receipts"."issued_on", "charging_receipts"."issued_at", "charging_receipts"."issued_by", "charging_receipts"."jurisdiction", "charging_receipts"."time_zone", "charging_receipts"."currency", "charging_receipts"."language", "charging_receipts"."issuer", "charging_receipts"."logo_id", "charging_receipts"."recipient", "charging_receipts"."vehicle_reference", "charging_receipts"."employer_name", "charging_receipts"."employer_address", "charging_receipts"."cost_basis", "charging_receipts"."stations", "charging_receipts"."total_cents", "charging_receipts"."overrides_used", "charging_receipts"."pdf", "charging_receipts"."pdf_sha256") = 0
        ELSE num_nulls("charging_receipts"."number", "charging_receipts"."issued_on", "charging_receipts"."issued_at", "charging_receipts"."issued_by", "charging_receipts"."jurisdiction", "charging_receipts"."time_zone", "charging_receipts"."currency", "charging_receipts"."language", "charging_receipts"."issuer", "charging_receipts"."recipient", "charging_receipts"."vehicle_reference", "charging_receipts"."employer_name", "charging_receipts"."employer_address", "charging_receipts"."cost_basis", "charging_receipts"."stations", "charging_receipts"."overrides_used", "charging_receipts"."pdf", "charging_receipts"."pdf_sha256") = 0
      END)
);
--> statement-breakpoint
ALTER TABLE "charging_receipt_lines" ADD CONSTRAINT "charging_receipt_lines_charging_receipt_id_charging_receipts_id_fk" FOREIGN KEY ("charging_receipt_id") REFERENCES "public"."charging_receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charging_receipt_lines" ADD CONSTRAINT "charging_receipt_lines_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charging_receipts" ADD CONSTRAINT "charging_receipts_assignment_id_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."assignments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charging_receipts" ADD CONSTRAINT "charging_receipts_issued_by_users_id_fk" FOREIGN KEY ("issued_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charging_receipts" ADD CONSTRAINT "charging_receipts_logo_id_logos_id_fk" FOREIGN KEY ("logo_id") REFERENCES "public"."logos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "charging_receipt_lines_receipt_idx" ON "charging_receipt_lines" USING btree ("charging_receipt_id");--> statement-breakpoint
CREATE UNIQUE INDEX "charging_receipt_lines_holds_transaction_key" ON "charging_receipt_lines" USING btree ("transaction_id") WHERE NOT "charging_receipt_lines"."released";--> statement-breakpoint
CREATE INDEX "charging_receipts_assignment_idx" ON "charging_receipts" USING btree ("assignment_id");--> statement-breakpoint
-- What follows is written by hand: Drizzle does not describe triggers.

-- An issued Charging Receipt and its stored PDF are never changed or deleted.
-- A Charging Receipt covers a receipt-only Assignment, for good, starts as a
-- Draft and is issued only with lines that are all frozen (spec sections 2.10
-- and 5.6). With quantity only a frozen line has neither price nor amount.
CREATE FUNCTION charging_receipts_guard() RETURNS trigger LANGUAGE plpgsql AS $$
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
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER charging_receipts_guard BEFORE INSERT OR UPDATE OR DELETE ON "charging_receipts"
	FOR EACH ROW EXECUTE FUNCTION charging_receipts_guard();
--> statement-breakpoint
-- The lines of an issued Charging Receipt are never changed, removed or added
-- to. Nothing releases a line yet.
CREATE FUNCTION charging_receipt_lines_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	-- Waits for an Issue that is under way, so that no line slips onto the Charging Receipt beside it.
	PERFORM FROM charging_receipts WHERE
		(TG_OP <> 'INSERT' AND id = OLD.charging_receipt_id) OR (TG_OP <> 'DELETE' AND id = NEW.charging_receipt_id)
		FOR SHARE;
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
		RAISE EXCEPTION 'nothing releases a line of a Charging Receipt' USING ERRCODE = 'restrict_violation';
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER charging_receipt_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON "charging_receipt_lines"
	FOR EACH ROW EXECUTE FUNCTION charging_receipt_lines_guard();
--> statement-breakpoint
-- A Transaction is on an Invoice or on a Charging Receipt, never both (spec
-- section 2.10): a line that holds a Transaction is refused while a line of
-- the other kind of document holds it. Two lines that arrive in the same
-- moment wait for each other, so that neither misses the other.
CREATE FUNCTION transaction_on_one_kind_of_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	held boolean;
BEGIN
	IF NEW.released THEN
		RETURN NEW;
	END IF;
	PERFORM pg_advisory_xact_lock(hashtextextended('transaction on a document ' || NEW.transaction_id::text, 0));
	IF TG_TABLE_NAME = 'invoice_lines' THEN
		held := EXISTS (
			SELECT FROM charging_receipt_lines WHERE transaction_id = NEW.transaction_id AND NOT released
		);
	ELSE
		held := EXISTS (
			SELECT FROM invoice_lines WHERE transaction_id = NEW.transaction_id AND NOT released
		);
	END IF;
	IF held THEN
		RAISE EXCEPTION 'a Transaction is on an Invoice or on a Charging Receipt, never both'
			USING ERRCODE = 'unique_violation', CONSTRAINT = 'transaction_on_one_kind_of_document';
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER invoice_lines_one_kind_of_document BEFORE INSERT OR UPDATE OF transaction_id, released ON "invoice_lines"
	FOR EACH ROW EXECUTE FUNCTION transaction_on_one_kind_of_document();
--> statement-breakpoint
CREATE TRIGGER charging_receipt_lines_one_kind_of_document BEFORE INSERT OR UPDATE OF transaction_id, released ON "charging_receipt_lines"
	FOR EACH ROW EXECUTE FUNCTION transaction_on_one_kind_of_document();
