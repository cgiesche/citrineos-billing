CREATE TABLE "releases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"transaction_id" uuid NOT NULL,
	"meter_start_wh" integer NOT NULL,
	"meter_stop_wh" integer NOT NULL,
	"released_by" uuid NOT NULL,
	"released_at" timestamp with time zone NOT NULL,
	CONSTRAINT "releases_readings_check" CHECK ("releases"."meter_stop_wh" >= "releases"."meter_start_wh")
);
--> statement-breakpoint
ALTER TABLE "releases" ADD CONSTRAINT "releases_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "releases" ADD CONSTRAINT "releases_released_by_users_id_fk" FOREIGN KEY ("released_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "releases_readings_key" ON "releases" USING btree ("transaction_id","meter_start_wh","meter_stop_wh");--> statement-breakpoint
-- What follows is written by hand: Drizzle does not describe triggers.

-- Releasing a Held Transaction names the User, and an act that names a User
-- is never changed (spec section 11): a release is neither changed nor deleted.
CREATE FUNCTION releases_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'DELETE' THEN
		RAISE EXCEPTION 'a release cannot be deleted' USING ERRCODE = 'restrict_violation';
	END IF;
	RAISE EXCEPTION 'a release cannot be changed' USING ERRCODE = 'restrict_violation';
END $$;
--> statement-breakpoint
CREATE TRIGGER releases_guard BEFORE UPDATE OR DELETE ON "releases"
	FOR EACH ROW EXECUTE FUNCTION releases_guard();