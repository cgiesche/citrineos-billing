CREATE TABLE "dismissals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transaction_id" uuid NOT NULL,
	"reason" text NOT NULL,
	"dismissed_by" uuid NOT NULL,
	"dismissed_at" timestamp with time zone NOT NULL,
	"restored_by" uuid,
	"restored_at" timestamp with time zone,
	CONSTRAINT "dismissals_reason_check" CHECK (btrim("dismissals"."reason") <> ''),
	CONSTRAINT "dismissals_restore_check" CHECK (("dismissals"."restored_by" IS NULL) = ("dismissals"."restored_at" IS NULL))
);
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "contact_person" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "default_billing_mode" "billing_mode" DEFAULT 'invoiced' NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "tax_identifiers" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "dismissals" ADD CONSTRAINT "dismissals_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dismissals" ADD CONSTRAINT "dismissals_dismissed_by_users_id_fk" FOREIGN KEY ("dismissed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dismissals" ADD CONSTRAINT "dismissals_restored_by_users_id_fk" FOREIGN KEY ("restored_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "dismissals_transaction_idx" ON "dismissals" USING btree ("transaction_id");--> statement-breakpoint
CREATE UNIQUE INDEX "dismissals_one_in_force_key" ON "dismissals" USING btree ("transaction_id") WHERE "dismissals"."restored_at" IS NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_business_only_check" CHECK ("customers"."kind" = 'business' OR ("customers"."contact_person" = '' AND "customers"."tax_identifiers" = '[]'::jsonb));--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_email_check" CHECK ("customers"."email" IS NULL OR "customers"."email" <> '');--> statement-breakpoint
-- What follows is written by hand: Drizzle does not describe triggers.

-- The Billing Mode is fixed for the life of an Assignment, and so are its
-- Authorization and its Customer: switching means ending it and starting a
-- new one (spec section 2.3).
CREATE FUNCTION assignments_keep_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF NEW.billing_mode IS DISTINCT FROM OLD.billing_mode
		OR NEW.authorization_id IS DISTINCT FROM OLD.authorization_id
		OR NEW.customer_id IS DISTINCT FROM OLD.customer_id THEN
		RAISE EXCEPTION 'the Billing Mode, the Authorization and the Customer of an Assignment cannot be changed'
			USING ERRCODE = 'restrict_violation';
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER assignments_keep_identity BEFORE UPDATE ON "assignments"
	FOR EACH ROW EXECUTE FUNCTION assignments_keep_identity();
--> statement-breakpoint
-- Dismissing and restoring name the User, and an act that names a User is
-- never changed (spec section 2.10): a dismissal is never deleted, and the
-- only change to it is the one restore.
CREATE FUNCTION dismissals_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'DELETE' THEN
		RAISE EXCEPTION 'a dismissal cannot be deleted' USING ERRCODE = 'restrict_violation';
	END IF;
	IF OLD.restored_at IS NOT NULL
		OR NEW.restored_at IS NULL
		OR (NEW.id, NEW.transaction_id, NEW.reason, NEW.dismissed_by, NEW.dismissed_at)
			IS DISTINCT FROM (OLD.id, OLD.transaction_id, OLD.reason, OLD.dismissed_by, OLD.dismissed_at) THEN
		RAISE EXCEPTION 'a dismissal cannot be changed, only restored once' USING ERRCODE = 'restrict_violation';
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER dismissals_guard BEFORE UPDATE OR DELETE ON "dismissals"
	FOR EACH ROW EXECUTE FUNCTION dismissals_guard();
