ALTER TYPE "public"."billing_mode" ADD VALUE 'receiptOnly';--> statement-breakpoint
CREATE TABLE "cost_basis_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid NOT NULL,
	"valid_from" date NOT NULL,
	"method" text NOT NULL,
	CONSTRAINT "cost_basis_changes_day_key" UNIQUE("assignment_id","valid_from")
);
--> statement-breakpoint
CREATE TABLE "household_prices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid NOT NULL,
	"valid_from" date NOT NULL,
	"price" integer NOT NULL,
	CONSTRAINT "household_prices_day_key" UNIQUE("assignment_id","valid_from"),
	CONSTRAINT "household_prices_price_check" CHECK ("household_prices"."price" >= 0)
);
--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "cost_basis_method" text;--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "vehicle_reference" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "employer_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "employer_address" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "cost_basis_changes" ADD CONSTRAINT "cost_basis_changes_assignment_id_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."assignments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_prices" ADD CONSTRAINT "household_prices_assignment_id_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."assignments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_cost_basis_check" CHECK (("assignments"."billing_mode" = 'invoiced') = ("assignments"."cost_basis_method" IS NULL));--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_tariff_check" CHECK ("assignments"."billing_mode" = 'invoiced' OR "assignments"."tariff_id" IS NULL);--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_receipt_details_check" CHECK ("assignments"."billing_mode" <> 'invoiced' OR ("assignments"."vehicle_reference" = '' AND "assignments"."employer_name" = '' AND "assignments"."employer_address" = ''));