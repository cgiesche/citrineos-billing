ALTER TABLE "assignments" ADD COLUMN "tariff_id" uuid;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD COLUMN "flat_fee_cents" integer;--> statement-breakpoint
ALTER TABLE "price_versions" ADD COLUMN "flat_fee_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "tariffs" ADD COLUMN "archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_tariff_id_tariffs_id_fk" FOREIGN KEY ("tariff_id") REFERENCES "public"."tariffs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_versions" ADD CONSTRAINT "price_versions_flat_fee_check" CHECK ("price_versions"."flat_fee_cents" >= 0);--> statement-breakpoint
ALTER TABLE "tariffs" ADD CONSTRAINT "tariffs_default_not_archived_check" CHECK (NOT ("tariffs"."is_default" AND "tariffs"."archived"));--> statement-breakpoint
-- What follows is written by hand: Drizzle does not describe triggers or rows.

-- The lines frozen so far were priced without a flat fee.
ALTER TABLE "invoice_lines" DISABLE TRIGGER invoice_lines_guard;
--> statement-breakpoint
UPDATE "invoice_lines" SET flat_fee_cents = 0 WHERE position IS NOT NULL;
--> statement-breakpoint
ALTER TABLE "invoice_lines" ENABLE TRIGGER invoice_lines_guard;
--> statement-breakpoint
-- As before, with the flat fee among what a frozen line holds.
CREATE OR REPLACE FUNCTION invoices_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'INSERT' THEN
		IF NEW.state = 'issued' THEN
			RAISE EXCEPTION 'an Invoice is issued from a Draft' USING ERRCODE = 'restrict_violation';
		END IF;
		RETURN NEW;
	END IF;
	IF OLD.state = 'issued' THEN
		RAISE EXCEPTION 'an issued Invoice cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	IF TG_OP = 'DELETE' THEN
		RETURN OLD;
	END IF;
	IF NEW.state = 'issued' THEN
		IF NOT EXISTS (SELECT FROM invoice_lines WHERE invoice_id = NEW.id) THEN
			RAISE EXCEPTION 'an Invoice without lines cannot be issued' USING ERRCODE = 'restrict_violation';
		END IF;
		IF EXISTS (
			SELECT FROM invoice_lines WHERE invoice_id = NEW.id AND num_nulls(
				position, started_at, ended_at, station_name, label, meter_start_wh, meter_stop_wh,
				quantity, unit_code, unit_price, flat_fee_cents, price_version_id, vat_category,
				vat_rate_basis_points, amount_cents
			) > 0
		) THEN
			RAISE EXCEPTION 'an Invoice cannot be issued before every line is frozen' USING ERRCODE = 'restrict_violation';
		END IF;
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
-- A Price Version is never changed once a line of an issued Invoice was priced
-- with it (spec section 2.5). Only Issue sets the Price Version of a line, and
-- the foreign key of the line already keeps the Price Version from being deleted.
CREATE FUNCTION price_versions_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF EXISTS (SELECT FROM invoice_lines WHERE price_version_id = OLD.id) THEN
		RAISE EXCEPTION 'a Price Version that priced an issued Invoice cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER price_versions_guard BEFORE UPDATE ON "price_versions"
	FOR EACH ROW EXECUTE FUNCTION price_versions_guard();
--> statement-breakpoint
-- Exactly one Tariff is the default at all times. The unique index allows at
-- most one; this refuses a commit that leaves none. It is checked at commit,
-- so that the default can move from one Tariff to another within a transaction.
CREATE FUNCTION tariffs_one_default() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF (SELECT count(*) FROM tariffs WHERE is_default) <> 1 THEN
		RAISE EXCEPTION 'exactly one Tariff is the default' USING ERRCODE = 'restrict_violation';
	END IF;
	RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER tariffs_one_default AFTER INSERT OR UPDATE OR DELETE ON "tariffs"
	DEFERRABLE INITIALLY DEFERRED
	FOR EACH ROW EXECUTE FUNCTION tariffs_one_default();
