ALTER TYPE "public"."price_kind" ADD VALUE 'net';--> statement-breakpoint
ALTER TABLE "invoices" DROP CONSTRAINT "invoices_state_check";--> statement-breakpoint
-- A Draft carries the Price Kind it lies within from here on. Every Tariff
-- was gross so far, so every Draft that exists holds gross lines.
UPDATE "invoices" SET "price_kind" = 'gross' WHERE "state" = 'draft';--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "requested_from" date;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "requested_to" date;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_requested_period_check" CHECK (("invoices"."requested_from" IS NULL) = ("invoices"."requested_to" IS NULL) AND "invoices"."requested_to" >= "invoices"."requested_from");--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_state_check" CHECK (CASE "invoices"."state"
        WHEN 'draft' THEN num_nonnulls("invoices"."number", "invoices"."issued_on", "invoices"."issued_at", "invoices"."issued_by", "invoices"."jurisdiction", "invoices"."time_zone", "invoices"."currency", "invoices"."language", "invoices"."tax_regime", "invoices"."seller", "invoices"."logo_id", "invoices"."payment_term_days", "invoices"."due_on", "invoices"."stations", "invoices"."buyer", "invoices"."total_gross_cents", "invoices"."total_vat_cents", "invoices"."total_net_cents", "invoices"."vat_breakdown", "invoices"."overrides_used", "invoices"."pdf", "invoices"."pdf_sha256") = 0
        ELSE num_nulls("invoices"."number", "invoices"."issued_on", "invoices"."issued_at", "invoices"."issued_by", "invoices"."jurisdiction", "invoices"."time_zone", "invoices"."currency", "invoices"."language", "invoices"."tax_regime", "invoices"."price_kind", "invoices"."seller", "invoices"."buyer", "invoices"."total_gross_cents", "invoices"."total_vat_cents", "invoices"."total_net_cents", "invoices"."vat_breakdown", "invoices"."pdf", "invoices"."pdf_sha256") = 0
      END);