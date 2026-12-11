CREATE TABLE "overrides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"series" text NOT NULL,
	"valid_from" date NOT NULL,
	"value" integer NOT NULL,
	"reason" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"removed_by" uuid,
	"removed_at" timestamp with time zone,
	CONSTRAINT "overrides_value_check" CHECK ("overrides"."value" >= 0),
	CONSTRAINT "overrides_reason_check" CHECK (btrim("overrides"."reason") <> ''),
	CONSTRAINT "overrides_removal_check" CHECK (("overrides"."removed_by" IS NULL) = ("overrides"."removed_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "tax_regime_settings" (
	"valid_from" date PRIMARY KEY NOT NULL,
	"tax_regime" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_state_check";--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "overrides_used" jsonb;--> statement-breakpoint
ALTER TABLE "overrides" ADD CONSTRAINT "overrides_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "overrides" ADD CONSTRAINT "overrides_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "overrides_one_in_force_key" ON "overrides" USING btree ("series","valid_from") WHERE "overrides"."removed_at" IS NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_state_check" CHECK (CASE "invoices"."state"
        WHEN 'draft' THEN num_nonnulls("invoices"."number", "invoices"."issued_on", "invoices"."issued_at", "invoices"."issued_by", "invoices"."jurisdiction", "invoices"."time_zone", "invoices"."currency", "invoices"."tax_regime", "invoices"."price_kind", "invoices"."seller", "invoices"."logo_id", "invoices"."payment_term_days", "invoices"."due_on", "invoices"."stations", "invoices"."buyer", "invoices"."total_gross_cents", "invoices"."total_vat_cents", "invoices"."total_net_cents", "invoices"."vat_breakdown", "invoices"."overrides_used", "invoices"."pdf", "invoices"."pdf_sha256") = 0
        ELSE num_nulls("invoices"."number", "invoices"."issued_on", "invoices"."issued_at", "invoices"."issued_by", "invoices"."jurisdiction", "invoices"."time_zone", "invoices"."currency", "invoices"."tax_regime", "invoices"."price_kind", "invoices"."seller", "invoices"."buyer", "invoices"."total_gross_cents", "invoices"."total_vat_cents", "invoices"."total_net_cents", "invoices"."vat_breakdown", "invoices"."pdf", "invoices"."pdf_sha256") = 0
      END);--> statement-breakpoint
-- What follows is written by hand: Drizzle does not describe triggers.

-- Creating and removing an Override name the User, and an act that names a
-- User is never changed (spec section 2.10): an Override is never deleted,
-- and the only change to it is the one removal.
CREATE FUNCTION overrides_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'DELETE' THEN
		RAISE EXCEPTION 'an Override cannot be deleted' USING ERRCODE = 'restrict_violation';
	END IF;
	IF OLD.removed_at IS NOT NULL
		OR NEW.removed_at IS NULL
		OR (NEW.id, NEW.series, NEW.valid_from, NEW.value, NEW.reason, NEW.created_by, NEW.created_at)
			IS DISTINCT FROM (OLD.id, OLD.series, OLD.valid_from, OLD.value, OLD.reason, OLD.created_by, OLD.created_at) THEN
		RAISE EXCEPTION 'an Override cannot be changed, only removed once' USING ERRCODE = 'restrict_violation';
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER overrides_guard BEFORE UPDATE OR DELETE ON "overrides"
	FOR EACH ROW EXECUTE FUNCTION overrides_guard();
--> statement-breakpoint
-- As before (migration 0010), but a frozen line need not hold a VAT rate:
-- under a Tax Regime without VAT there is none.
CREATE OR REPLACE FUNCTION invoices_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	kept invoices;
BEGIN
	IF TG_OP = 'INSERT' THEN
		IF NEW.state = 'issued' THEN
			RAISE EXCEPTION 'an Invoice is issued from a Draft' USING ERRCODE = 'restrict_violation';
		END IF;
		IF NEW.cancels_invoice_id IS NOT NULL AND NOT EXISTS (
			SELECT FROM invoices
			WHERE id = NEW.cancels_invoice_id AND state = 'issued' AND cancels_invoice_id IS NULL
		) THEN
			RAISE EXCEPTION 'only an issued Invoice that is no Cancellation Invoice can be cancelled' USING ERRCODE = 'restrict_violation';
		END IF;
		RETURN NEW;
	END IF;
	IF OLD.state = 'issued' THEN
		IF TG_OP = 'UPDATE' THEN
			kept := OLD;
			kept.paid_on := NEW.paid_on;
			kept.payment_note := NEW.payment_note;
			IF kept IS NOT DISTINCT FROM NEW THEN
				RETURN NEW;
			END IF;
		END IF;
		RAISE EXCEPTION 'an issued Invoice cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	IF TG_OP = 'DELETE' THEN
		RETURN OLD;
	END IF;
	IF NEW.cancels_invoice_id IS DISTINCT FROM OLD.cancels_invoice_id THEN
		RAISE EXCEPTION 'what an Invoice cancels cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	IF NEW.state = 'issued' THEN
		IF NOT EXISTS (SELECT FROM invoice_lines WHERE invoice_id = NEW.id) THEN
			RAISE EXCEPTION 'an Invoice without lines cannot be issued' USING ERRCODE = 'restrict_violation';
		END IF;
		IF EXISTS (
			SELECT FROM invoice_lines WHERE invoice_id = NEW.id AND num_nulls(
				position, started_at, ended_at, station_name, label, meter_start_wh, meter_stop_wh,
				quantity, unit_code, unit_price, flat_fee_cents, price_version_id, vat_category,
				amount_cents
			) > 0
		) THEN
			RAISE EXCEPTION 'an Invoice cannot be issued before every line is frozen' USING ERRCODE = 'restrict_violation';
		END IF;
		IF NEW.cancels_invoice_id IS NOT NULL AND EXISTS (
			SELECT FROM invoice_lines WHERE invoice_id = NEW.cancels_invoice_id AND NOT released
		) THEN
			RAISE EXCEPTION 'a Cancellation Invoice cannot be issued before the lines of the Invoice are released' USING ERRCODE = 'restrict_violation';
		END IF;
	END IF;
	RETURN NEW;
END $$;
