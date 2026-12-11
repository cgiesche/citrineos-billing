ALTER TABLE "invoices" DROP CONSTRAINT "invoices_state_check";--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "document_language" text DEFAULT 'de' NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "language" text;--> statement-breakpoint
-- Written by hand: every document issued so far is German.
ALTER TABLE "invoices" DISABLE TRIGGER invoices_guard;
--> statement-breakpoint
UPDATE "invoices" SET language = 'de' WHERE state = 'issued';
--> statement-breakpoint
ALTER TABLE "invoices" ENABLE TRIGGER invoices_guard;
--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_document_language_check" CHECK ("customers"."document_language" IN ('de', 'en'));--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_language_check" CHECK ("invoices"."language" IN ('de', 'en'));--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_state_check" CHECK (CASE "invoices"."state"
        WHEN 'draft' THEN num_nonnulls("invoices"."number", "invoices"."issued_on", "invoices"."issued_at", "invoices"."issued_by", "invoices"."jurisdiction", "invoices"."time_zone", "invoices"."currency", "invoices"."language", "invoices"."tax_regime", "invoices"."price_kind", "invoices"."seller", "invoices"."logo_id", "invoices"."payment_term_days", "invoices"."due_on", "invoices"."stations", "invoices"."buyer", "invoices"."total_gross_cents", "invoices"."total_vat_cents", "invoices"."total_net_cents", "invoices"."vat_breakdown", "invoices"."overrides_used", "invoices"."pdf", "invoices"."pdf_sha256") = 0
        ELSE num_nulls("invoices"."number", "invoices"."issued_on", "invoices"."issued_at", "invoices"."issued_by", "invoices"."jurisdiction", "invoices"."time_zone", "invoices"."currency", "invoices"."language", "invoices"."tax_regime", "invoices"."price_kind", "invoices"."seller", "invoices"."buyer", "invoices"."total_gross_cents", "invoices"."total_vat_cents", "invoices"."total_net_cents", "invoices"."vat_breakdown", "invoices"."pdf", "invoices"."pdf_sha256") = 0
      END);