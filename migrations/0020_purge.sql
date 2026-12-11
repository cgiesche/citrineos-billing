CREATE TABLE "document_stubs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"number" text NOT NULL,
	"kind" text NOT NULL,
	"issued_on" date NOT NULL,
	"customer_number" integer NOT NULL,
	"purged_by" uuid NOT NULL,
	"purged_at" timestamp with time zone NOT NULL,
	CONSTRAINT "document_stubs_number_unique" UNIQUE("number"),
	CONSTRAINT "document_stubs_kind_check" CHECK ("document_stubs"."kind" IN ('invoice', 'cancellationInvoice', 'chargingReceipt'))
);
--> statement-breakpoint
CREATE TABLE "retention_horizon" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"years" integer NOT NULL,
	CONSTRAINT "retention_horizon_single_row_check" CHECK ("retention_horizon"."id"),
	CONSTRAINT "retention_horizon_years_check" CHECK ("retention_horizon"."years" BETWEEN 0 AND 99)
);
--> statement-breakpoint
ALTER TABLE "charging_receipts" DROP CONSTRAINT "charging_receipts_replaces_charging_receipt_id_charging_receipts_id_fk";
--> statement-breakpoint
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_cancels_invoice_id_invoices_id_fk";
--> statement-breakpoint
ALTER TABLE "document_stubs" ADD CONSTRAINT "document_stubs_purged_by_users_id_fk" FOREIGN KEY ("purged_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- What follows is written by hand: Drizzle does not describe triggers.

-- A stub stays for good (spec section 12.4): it is never changed or deleted.
CREATE FUNCTION document_stubs_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'the stub of a purged document cannot be changed or deleted' USING ERRCODE = 'restrict_violation';
END $$;
--> statement-breakpoint
CREATE TRIGGER document_stubs_guard BEFORE UPDATE OR DELETE ON "document_stubs"
	FOR EACH ROW EXECUTE FUNCTION document_stubs_guard();
--> statement-breakpoint
-- A Purge is the one act that deletes what is otherwise kept for good (ADR
-- 0010): an issued document with its lines and Deliveries, and the dismissals and releases
-- of a Transaction it removes. The guards keep refusing every other delete:
-- each now guards deletes through a trigger of its own, which stands aside
-- only inside a transaction that declared itself a Purge
-- (`citrineos_billing.purging`, set for that transaction alone). What a
-- guard does on insert and update is untouched.
DROP TRIGGER invoices_guard ON "invoices";
--> statement-breakpoint
CREATE TRIGGER invoices_guard BEFORE INSERT OR UPDATE ON "invoices"
	FOR EACH ROW EXECUTE FUNCTION invoices_guard();
--> statement-breakpoint
CREATE TRIGGER invoices_guard_delete BEFORE DELETE ON "invoices"
	FOR EACH ROW WHEN (current_setting('citrineos_billing.purging', true) IS DISTINCT FROM 'on')
	EXECUTE FUNCTION invoices_guard();
--> statement-breakpoint
DROP TRIGGER invoice_lines_guard ON "invoice_lines";
--> statement-breakpoint
CREATE TRIGGER invoice_lines_guard BEFORE INSERT OR UPDATE ON "invoice_lines"
	FOR EACH ROW EXECUTE FUNCTION invoice_lines_guard();
--> statement-breakpoint
CREATE TRIGGER invoice_lines_guard_delete BEFORE DELETE ON "invoice_lines"
	FOR EACH ROW WHEN (current_setting('citrineos_billing.purging', true) IS DISTINCT FROM 'on')
	EXECUTE FUNCTION invoice_lines_guard();
--> statement-breakpoint
DROP TRIGGER charging_receipts_guard ON "charging_receipts";
--> statement-breakpoint
CREATE TRIGGER charging_receipts_guard BEFORE INSERT OR UPDATE ON "charging_receipts"
	FOR EACH ROW EXECUTE FUNCTION charging_receipts_guard();
--> statement-breakpoint
CREATE TRIGGER charging_receipts_guard_delete BEFORE DELETE ON "charging_receipts"
	FOR EACH ROW WHEN (current_setting('citrineos_billing.purging', true) IS DISTINCT FROM 'on')
	EXECUTE FUNCTION charging_receipts_guard();
--> statement-breakpoint
DROP TRIGGER charging_receipt_lines_guard ON "charging_receipt_lines";
--> statement-breakpoint
CREATE TRIGGER charging_receipt_lines_guard BEFORE INSERT OR UPDATE ON "charging_receipt_lines"
	FOR EACH ROW EXECUTE FUNCTION charging_receipt_lines_guard();
--> statement-breakpoint
CREATE TRIGGER charging_receipt_lines_guard_delete BEFORE DELETE ON "charging_receipt_lines"
	FOR EACH ROW WHEN (current_setting('citrineos_billing.purging', true) IS DISTINCT FROM 'on')
	EXECUTE FUNCTION charging_receipt_lines_guard();
--> statement-breakpoint
DROP TRIGGER dismissals_guard ON "dismissals";
--> statement-breakpoint
CREATE TRIGGER dismissals_guard BEFORE UPDATE ON "dismissals"
	FOR EACH ROW EXECUTE FUNCTION dismissals_guard();
--> statement-breakpoint
CREATE TRIGGER dismissals_guard_delete BEFORE DELETE ON "dismissals"
	FOR EACH ROW WHEN (current_setting('citrineos_billing.purging', true) IS DISTINCT FROM 'on')
	EXECUTE FUNCTION dismissals_guard();
--> statement-breakpoint
DROP TRIGGER releases_guard ON "releases";
--> statement-breakpoint
CREATE TRIGGER releases_guard BEFORE UPDATE ON "releases"
	FOR EACH ROW EXECUTE FUNCTION releases_guard();
--> statement-breakpoint
CREATE TRIGGER releases_guard_delete BEFORE DELETE ON "releases"
	FOR EACH ROW WHEN (current_setting('citrineos_billing.purging', true) IS DISTINCT FROM 'on')
	EXECUTE FUNCTION releases_guard();
--> statement-breakpoint
-- The Deliveries of a document go with it in a Purge (spec section 12.4).
DROP TRIGGER deliveries_guard ON "deliveries";
--> statement-breakpoint
CREATE TRIGGER deliveries_guard BEFORE INSERT OR UPDATE ON "deliveries"
	FOR EACH ROW EXECUTE FUNCTION deliveries_guard();
--> statement-breakpoint
CREATE TRIGGER deliveries_guard_delete BEFORE DELETE ON "deliveries"
	FOR EACH ROW WHEN (current_setting('citrineos_billing.purging', true) IS DISTINCT FROM 'on')
	EXECUTE FUNCTION deliveries_guard();
