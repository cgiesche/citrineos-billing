CREATE TYPE "public"."delivery_channel" AS ENUM('email', 'download');--> statement-breakpoint
CREATE TYPE "public"."delivery_outcome" AS ENUM('accepted', 'failed');--> statement-breakpoint
CREATE TABLE "deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sequence" bigint GENERATED ALWAYS AS IDENTITY (sequence name "deliveries_sequence_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"invoice_id" uuid,
	"charging_receipt_id" uuid,
	"channel" "delivery_channel" NOT NULL,
	"attempted_at" timestamp with time zone NOT NULL,
	"attempted_by" uuid NOT NULL,
	"recipients" jsonb,
	"bcc" text,
	"outcome" "delivery_outcome",
	"server_response" text,
	"message_id" text,
	CONSTRAINT "deliveries_document_check" CHECK (num_nonnulls("deliveries"."invoice_id", "deliveries"."charging_receipt_id") = 1),
	CONSTRAINT "deliveries_channel_check" CHECK (CASE "deliveries"."channel"
        WHEN 'download' THEN num_nonnulls("deliveries"."recipients", "deliveries"."bcc", "deliveries"."outcome", "deliveries"."server_response", "deliveries"."message_id") = 0
        ELSE num_nulls("deliveries"."recipients", "deliveries"."outcome", "deliveries"."server_response", "deliveries"."message_id") = 0
          AND jsonb_typeof("deliveries"."recipients") = 'array' AND jsonb_array_length("deliveries"."recipients") > 0
      END)
);
--> statement-breakpoint
ALTER TABLE "operator" ADD COLUMN "email_reply_to" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "operator" ADD COLUMN "email_bcc" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "operator" ADD COLUMN "email_signatures" jsonb DEFAULT '{"de":"","en":""}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_charging_receipt_id_charging_receipts_id_fk" FOREIGN KEY ("charging_receipt_id") REFERENCES "public"."charging_receipts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_attempted_by_users_id_fk" FOREIGN KEY ("attempted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deliveries_invoice_idx" ON "deliveries" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "deliveries_charging_receipt_idx" ON "deliveries" USING btree ("charging_receipt_id");--> statement-breakpoint
-- What follows is written by hand: Drizzle does not describe triggers.

-- A Delivery is one recorded attempt and names a User: it is never changed
-- or deleted (spec sections 2.10, 8 and 11). Only an issued document has one.
CREATE FUNCTION deliveries_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'DELETE' THEN
		RAISE EXCEPTION 'a Delivery cannot be deleted' USING ERRCODE = 'restrict_violation';
	END IF;
	IF TG_OP = 'UPDATE' THEN
		RAISE EXCEPTION 'a Delivery cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	IF NOT EXISTS (SELECT FROM invoices WHERE id = NEW.invoice_id AND state = 'issued')
		AND NOT EXISTS (SELECT FROM charging_receipts WHERE id = NEW.charging_receipt_id AND state = 'issued') THEN
		RAISE EXCEPTION 'only an issued document has a Delivery' USING ERRCODE = 'restrict_violation';
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER deliveries_guard BEFORE INSERT OR UPDATE OR DELETE ON "deliveries"
	FOR EACH ROW EXECUTE FUNCTION deliveries_guard();