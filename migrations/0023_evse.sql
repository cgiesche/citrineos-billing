ALTER TABLE "charging_receipt_lines" ADD COLUMN "evse_id" text;--> statement-breakpoint
ALTER TABLE "charging_receipt_lines" ADD COLUMN "evse_number" integer;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD COLUMN "evse_id" text;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD COLUMN "evse_number" integer;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "citrineos_evse_id" integer;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "evse_id" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "evse_number" integer;