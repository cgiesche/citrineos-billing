ALTER TABLE "invoice_lines" DROP CONSTRAINT "invoice_lines_transaction_id_unique";--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD COLUMN "released" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "cancels_invoice_id" uuid;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "cancellation_reason" text;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "paid_on" date;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "payment_note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_cancels_invoice_id_invoices_id_fk" FOREIGN KEY ("cancels_invoice_id") REFERENCES "public"."invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_lines_holds_transaction_key" ON "invoice_lines" USING btree ("transaction_id") WHERE NOT "invoice_lines"."released";--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_cancels_invoice_id_unique" UNIQUE("cancels_invoice_id");--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_cancellation_check" CHECK (("invoices"."cancels_invoice_id" IS NULL) = ("invoices"."cancellation_reason" IS NULL) AND "invoices"."cancels_invoice_id" <> "invoices"."id");--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_payment_check" CHECK (("invoices"."paid_on" IS NULL OR ("invoices"."state" = 'issued' AND "invoices"."cancels_invoice_id" IS NULL)) AND ("invoices"."payment_note" = '' OR "invoices"."paid_on" IS NOT NULL));-- What follows is written by hand: Drizzle does not describe triggers.--> statement-breakpoint
-- What follows is written by hand: Drizzle does not describe triggers.

-- An issued Invoice and its stored PDF are never changed or deleted; only its
-- payment status, a record beside the document, can change. An Invoice starts
-- as a Draft and is issued only with lines that are all frozen. A Cancellation
-- Invoice names an issued Invoice that is not itself a Cancellation Invoice,
-- for good, and is issued only once the lines of that Invoice are released
-- (spec sections 2.10 and 5.5).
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
				vat_rate_basis_points, amount_cents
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
--> statement-breakpoint
-- The lines of an issued Invoice are never changed, removed or added to, but
-- for one thing: a line is released, once and for good, when a Cancellation
-- Invoice names its Invoice. Apart from that, exactly the lines of a
-- Cancellation Invoice are released, from the start.
CREATE OR REPLACE FUNCTION invoice_lines_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	kept invoice_lines;
BEGIN
	-- Waits for an Issue that is under way, so that no line slips onto the Invoice beside it.
	PERFORM FROM invoices WHERE
		(TG_OP <> 'INSERT' AND id = OLD.invoice_id) OR (TG_OP <> 'DELETE' AND id = NEW.invoice_id)
		FOR SHARE;
	IF TG_OP = 'UPDATE' AND NEW.released AND NOT OLD.released THEN
		kept := OLD;
		kept.released := true;
		IF kept IS DISTINCT FROM NEW OR NOT EXISTS (
			SELECT FROM invoices AS original
			JOIN invoices AS cancellation ON cancellation.cancels_invoice_id = original.id
			WHERE original.id = OLD.invoice_id AND original.state = 'issued'
		) THEN
			RAISE EXCEPTION 'a line is released only by the cancellation of its Invoice' USING ERRCODE = 'restrict_violation';
		END IF;
		RETURN NEW;
	END IF;
	IF EXISTS (
		SELECT FROM invoices WHERE state = 'issued' AND (
			(TG_OP <> 'INSERT' AND id = OLD.invoice_id) OR (TG_OP <> 'DELETE' AND id = NEW.invoice_id)
		)
	) THEN
		RAISE EXCEPTION 'the lines of an issued Invoice cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	IF TG_OP = 'DELETE' THEN
		RETURN OLD;
	END IF;
	IF TG_OP = 'UPDATE' AND NEW.released <> OLD.released THEN
		RAISE EXCEPTION 'a released line cannot hold its Transaction again' USING ERRCODE = 'restrict_violation';
	END IF;
	IF TG_OP = 'INSERT' AND NEW.released <> EXISTS (
		SELECT FROM invoices WHERE id = NEW.invoice_id AND cancels_invoice_id IS NOT NULL
	) THEN
		RAISE EXCEPTION 'exactly the lines of a Cancellation Invoice are released from the start' USING ERRCODE = 'restrict_violation';
	END IF;
	RETURN NEW;
END $$;
