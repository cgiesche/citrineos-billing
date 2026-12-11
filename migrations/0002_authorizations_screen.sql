CREATE TABLE "exemptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"authorization_id" uuid NOT NULL,
	"valid_from" date NOT NULL,
	"valid_to" date,
	CONSTRAINT "exemptions_period_check" CHECK ("exemptions"."valid_to" IS NULL OR "exemptions"."valid_to" >= "exemptions"."valid_from")
);
--> statement-breakpoint
ALTER TABLE "authorizations" ADD COLUMN "operator_label" text;--> statement-breakpoint
ALTER TABLE "exemptions" ADD CONSTRAINT "exemptions_authorization_id_authorizations_id_fk" FOREIGN KEY ("authorization_id") REFERENCES "public"."authorizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "exemptions_authorization_idx" ON "exemptions" USING btree ("authorization_id");--> statement-breakpoint
CREATE INDEX "assignments_authorization_idx" ON "assignments" USING btree ("authorization_id");--> statement-breakpoint
ALTER TABLE "authorizations" ADD CONSTRAINT "authorizations_operator_label_check" CHECK ("authorizations"."operator_label" IS NULL OR ("authorizations"."operator_label" <> '' AND "authorizations"."operator_label" = btrim("authorizations"."operator_label")));--> statement-breakpoint
-- What follows is written by hand: Drizzle does not describe triggers.

-- The periods of all Assignments and Exemptions of one Authorization never
-- overlap: on any day an Authorization is assigned, exempt, or neither
-- (spec section 2.3). One function guards both tables. It judges what is
-- written from now on: Assignments that overlapped before stay as they are.
CREATE FUNCTION authorization_periods_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	conflict text;
BEGIN
	-- One writer per Authorization at a time, so that two periods written in
	-- the same moment see each other.
	PERFORM FROM authorizations WHERE id = NEW.authorization_id FOR NO KEY UPDATE;
	SELECT format('%s %s (%s to %s)', entry.kind, entry.id, entry.valid_from, coalesce(entry.valid_to::text, 'open-ended'))
		INTO conflict
		FROM (
			SELECT 'Assignment' AS kind, 'assignments' AS source, id, valid_from, valid_to
				FROM assignments WHERE authorization_id = NEW.authorization_id
			UNION ALL
			SELECT 'Exemption', 'exemptions', id, valid_from, valid_to
				FROM exemptions WHERE authorization_id = NEW.authorization_id
		) AS entry
		WHERE NOT (entry.source = TG_TABLE_NAME AND entry.id = NEW.id)
			AND entry.valid_from <= coalesce(NEW.valid_to, 'infinity')
			AND NEW.valid_from <= coalesce(entry.valid_to, 'infinity')
		ORDER BY entry.valid_from
		LIMIT 1;
	IF conflict IS NOT NULL THEN
		RAISE EXCEPTION 'the period overlaps % of the same Authorization', conflict
			USING ERRCODE = 'exclusion_violation';
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER assignments_periods_guard
	BEFORE INSERT OR UPDATE OF authorization_id, valid_from, valid_to ON "assignments"
	FOR EACH ROW EXECUTE FUNCTION authorization_periods_guard();
--> statement-breakpoint
CREATE TRIGGER exemptions_periods_guard
	BEFORE INSERT OR UPDATE OF authorization_id, valid_from, valid_to ON "exemptions"
	FOR EACH ROW EXECUTE FUNCTION authorization_periods_guard();
