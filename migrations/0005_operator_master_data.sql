CREATE TABLE "logos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"media_type" text NOT NULL,
	"data" "bytea" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "number_counters" (
	"range" text NOT NULL,
	"series" integer NOT NULL,
	"last_counter" integer NOT NULL,
	CONSTRAINT "number_counters_range_series_pk" PRIMARY KEY("range","series"),
	CONSTRAINT "number_counters_counter_check" CHECK ("number_counters"."last_counter" >= 0)
);
--> statement-breakpoint
CREATE TABLE "number_ranges" (
	"range" text PRIMARY KEY NOT NULL,
	"prefix" text NOT NULL,
	"with_year" boolean NOT NULL,
	"counter_digits" integer NOT NULL,
	CONSTRAINT "number_ranges_digits_check" CHECK ("number_ranges"."counter_digits" BETWEEN 1 AND 10)
);
--> statement-breakpoint
-- Written by hand: the two number ranges with the formats in use so far, and
-- the counters of the Invoice range carried over, one series per year.
INSERT INTO "number_ranges" ("range", "prefix", "with_year", "counter_digits") VALUES
	('invoice', 'RE', true, 4),
	('chargingReceipt', 'LB', true, 4);
--> statement-breakpoint
INSERT INTO "number_counters" ("range", "series", "last_counter")
	SELECT 'invoice', "year", "last_counter" FROM "invoice_number_counters";
--> statement-breakpoint
DROP TABLE "invoice_number_counters";--> statement-breakpoint
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_state_check";--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "logo_id" uuid;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "payment_term_days" integer;--> statement-breakpoint
ALTER TABLE "operator" ADD COLUMN "name_line_2" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "operator" ADD COLUMN "email" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "operator" ADD COLUMN "phone" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "operator" ADD COLUMN "website" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "operator" ADD COLUMN "logo_id" uuid;--> statement-breakpoint
ALTER TABLE "operator" ADD COLUMN "account_holder" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "operator" ADD COLUMN "iban" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "operator" ADD COLUMN "bic" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "operator" ADD COLUMN "bank_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "operator" ADD COLUMN "payment_term_days" integer DEFAULT 14;--> statement-breakpoint
ALTER TABLE "operator" ADD COLUMN "footer_texts" jsonb DEFAULT '{"de":"","en":""}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "number_counters" ADD CONSTRAINT "number_counters_range_number_ranges_range_fk" FOREIGN KEY ("range") REFERENCES "public"."number_ranges"("range") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_logo_id_logos_id_fk" FOREIGN KEY ("logo_id") REFERENCES "public"."logos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operator" ADD CONSTRAINT "operator_logo_id_logos_id_fk" FOREIGN KEY ("logo_id") REFERENCES "public"."logos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_state_check" CHECK (CASE "invoices"."state"
        WHEN 'draft' THEN num_nonnulls("invoices"."number", "invoices"."issued_on", "invoices"."issued_at", "invoices"."issued_by", "invoices"."jurisdiction", "invoices"."time_zone", "invoices"."currency", "invoices"."tax_regime", "invoices"."price_kind", "invoices"."seller", "invoices"."logo_id", "invoices"."payment_term_days", "invoices"."buyer", "invoices"."total_gross_cents", "invoices"."total_vat_cents", "invoices"."total_net_cents", "invoices"."vat_breakdown", "invoices"."pdf", "invoices"."pdf_sha256") = 0
        ELSE num_nulls("invoices"."number", "invoices"."issued_on", "invoices"."issued_at", "invoices"."issued_by", "invoices"."jurisdiction", "invoices"."time_zone", "invoices"."currency", "invoices"."tax_regime", "invoices"."price_kind", "invoices"."seller", "invoices"."buyer", "invoices"."total_gross_cents", "invoices"."total_vat_cents", "invoices"."total_net_cents", "invoices"."vat_breakdown", "invoices"."pdf", "invoices"."pdf_sha256") = 0
      END);--> statement-breakpoint
ALTER TABLE "operator" ADD CONSTRAINT "operator_payment_term_check" CHECK ("operator"."payment_term_days" >= 0);