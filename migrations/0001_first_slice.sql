CREATE TYPE "public"."billing_mode" AS ENUM('invoiced');--> statement-breakpoint
CREATE TYPE "public"."customer_kind" AS ENUM('private', 'business');--> statement-breakpoint
CREATE TYPE "public"."invoice_state" AS ENUM('draft', 'issued');--> statement-breakpoint
CREATE TYPE "public"."price_kind" AS ENUM('gross');--> statement-breakpoint
CREATE SEQUENCE "public"."customer_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 10001 CACHE 1;--> statement-breakpoint
CREATE TABLE "assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"authorization_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"billing_mode" "billing_mode" NOT NULL,
	"valid_from" date NOT NULL,
	"valid_to" date,
	CONSTRAINT "assignments_period_check" CHECK ("assignments"."valid_to" IS NULL OR "assignments"."valid_to" >= "assignments"."valid_from")
);
--> statement-breakpoint
CREATE TABLE "authorizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"citrineos_id" integer NOT NULL,
	"token_value" text NOT NULL,
	"token_type" text,
	"status" text,
	"citrineos_name" text,
	CONSTRAINT "authorizations_citrineos_id_unique" UNIQUE("citrineos_id")
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_number" integer DEFAULT nextval('customer_number_seq') NOT NULL,
	"kind" "customer_kind" NOT NULL,
	"name" text NOT NULL,
	"street" text DEFAULT '' NOT NULL,
	"postal_code" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"country" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "customers_customer_number_unique" UNIQUE("customer_number")
);
--> statement-breakpoint
CREATE TABLE "invoice_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"position" integer,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"station_name" text,
	"label" text,
	"meter_start_wh" integer,
	"meter_stop_wh" integer,
	"quantity" numeric(12, 3),
	"unit_code" text,
	"unit_price" numeric(10, 4),
	"price_version_id" uuid,
	"vat_category" text,
	"vat_rate_basis_points" integer,
	"amount_cents" integer,
	CONSTRAINT "invoice_lines_transaction_id_unique" UNIQUE("transaction_id")
);
--> statement-breakpoint
CREATE TABLE "invoice_number_counters" (
	"year" integer PRIMARY KEY NOT NULL,
	"last_counter" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"state" "invoice_state" DEFAULT 'draft' NOT NULL,
	"period_from" date NOT NULL,
	"period_to" date NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"number" text,
	"issued_on" date,
	"issued_at" timestamp with time zone,
	"issued_by" uuid,
	"jurisdiction" text,
	"time_zone" text,
	"currency" text,
	"tax_regime" text,
	"price_kind" "price_kind",
	"seller" jsonb,
	"buyer" jsonb,
	"total_gross_cents" integer,
	"total_vat_cents" integer,
	"total_net_cents" integer,
	"vat_breakdown" jsonb,
	"pdf" "bytea",
	"pdf_sha256" text,
	CONSTRAINT "invoices_number_unique" UNIQUE("number"),
	CONSTRAINT "invoices_period_check" CHECK ("invoices"."period_to" >= "invoices"."period_from"),
	CONSTRAINT "invoices_state_check" CHECK (CASE "invoices"."state"
        WHEN 'draft' THEN num_nonnulls("invoices"."number", "invoices"."issued_on", "invoices"."issued_at", "invoices"."issued_by", "invoices"."jurisdiction", "invoices"."time_zone", "invoices"."currency", "invoices"."tax_regime", "invoices"."price_kind", "invoices"."seller", "invoices"."buyer", "invoices"."total_gross_cents", "invoices"."total_vat_cents", "invoices"."total_net_cents", "invoices"."vat_breakdown", "invoices"."pdf", "invoices"."pdf_sha256") = 0
        ELSE num_nulls("invoices"."number", "invoices"."issued_on", "invoices"."issued_at", "invoices"."issued_by", "invoices"."jurisdiction", "invoices"."time_zone", "invoices"."currency", "invoices"."tax_regime", "invoices"."price_kind", "invoices"."seller", "invoices"."buyer", "invoices"."total_gross_cents", "invoices"."total_vat_cents", "invoices"."total_net_cents", "invoices"."vat_breakdown", "invoices"."pdf", "invoices"."pdf_sha256") = 0
      END)
);
--> statement-breakpoint
CREATE TABLE "operator" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"company_name" text DEFAULT '' NOT NULL,
	"street" text DEFAULT '' NOT NULL,
	"postal_code" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"country" text DEFAULT '' NOT NULL,
	"tax_identifiers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "operator_single_row_check" CHECK ("operator"."id")
);
--> statement-breakpoint
CREATE TABLE "price_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tariff_id" uuid NOT NULL,
	"valid_from" date NOT NULL,
	"energy_price" numeric(10, 4) NOT NULL,
	CONSTRAINT "price_versions_price_check" CHECK ("price_versions"."energy_price" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"citrineos_id" integer NOT NULL,
	"name" text NOT NULL,
	"protocol" text,
	"meter_serial_number" text,
	CONSTRAINT "stations_citrineos_id_unique" UNIQUE("citrineos_id")
);
--> statement-breakpoint
CREATE TABLE "tariffs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"price_kind" "price_kind" NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"citrineos_id" integer NOT NULL,
	"citrineos_transaction_id" text NOT NULL,
	"citrineos_station_id" integer,
	"authorization_id" uuid,
	"raw_token" text,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"meter_start_wh" integer,
	"meter_stop_wh" integer,
	"citrineos_total_kwh" double precision,
	"stop_reason" text,
	"station_name" text,
	"meter_serial_number" text,
	"location_name" text,
	"location_street" text,
	"location_postal_code" text,
	"location_city" text,
	"location_country" text,
	CONSTRAINT "transactions_citrineos_id_unique" UNIQUE("citrineos_id")
);
--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_authorization_id_authorizations_id_fk" FOREIGN KEY ("authorization_id") REFERENCES "public"."authorizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_price_version_id_price_versions_id_fk" FOREIGN KEY ("price_version_id") REFERENCES "public"."price_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_issued_by_users_id_fk" FOREIGN KEY ("issued_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_versions" ADD CONSTRAINT "price_versions_tariff_id_tariffs_id_fk" FOREIGN KEY ("tariff_id") REFERENCES "public"."tariffs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_authorization_id_authorizations_id_fk" FOREIGN KEY ("authorization_id") REFERENCES "public"."authorizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assignments_customer_idx" ON "assignments" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "invoice_lines_invoice_idx" ON "invoice_lines" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "invoices_customer_idx" ON "invoices" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "price_versions_tariff_valid_from_key" ON "price_versions" USING btree ("tariff_id","valid_from");--> statement-breakpoint
CREATE UNIQUE INDEX "tariffs_one_default_key" ON "tariffs" USING btree ("is_default") WHERE "tariffs"."is_default";--> statement-breakpoint
CREATE INDEX "transactions_authorization_started_idx" ON "transactions" USING btree ("authorization_id","started_at");--> statement-breakpoint
-- What follows is written by hand: Drizzle does not describe triggers or rows.

-- A Customer Number is never edited.
CREATE FUNCTION customers_keep_number() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF NEW.customer_number IS DISTINCT FROM OLD.customer_number THEN
		RAISE EXCEPTION 'a Customer Number cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER customers_keep_number BEFORE UPDATE ON "customers"
	FOR EACH ROW EXECUTE FUNCTION customers_keep_number();
--> statement-breakpoint
-- An issued Invoice and its stored PDF are never changed or deleted. An
-- Invoice starts as a Draft and is issued only with lines that are all frozen
-- (spec section 2.10).
CREATE FUNCTION invoices_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'INSERT' THEN
		IF NEW.state = 'issued' THEN
			RAISE EXCEPTION 'an Invoice is issued from a Draft' USING ERRCODE = 'restrict_violation';
		END IF;
		RETURN NEW;
	END IF;
	IF OLD.state = 'issued' THEN
		RAISE EXCEPTION 'an issued Invoice cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	IF TG_OP = 'DELETE' THEN
		RETURN OLD;
	END IF;
	IF NEW.state = 'issued' THEN
		IF NOT EXISTS (SELECT FROM invoice_lines WHERE invoice_id = NEW.id) THEN
			RAISE EXCEPTION 'an Invoice without lines cannot be issued' USING ERRCODE = 'restrict_violation';
		END IF;
		IF EXISTS (
			SELECT FROM invoice_lines WHERE invoice_id = NEW.id AND num_nulls(
				position, started_at, ended_at, station_name, label, meter_start_wh, meter_stop_wh,
				quantity, unit_code, unit_price, price_version_id, vat_category, vat_rate_basis_points, amount_cents
			) > 0
		) THEN
			RAISE EXCEPTION 'an Invoice cannot be issued before every line is frozen' USING ERRCODE = 'restrict_violation';
		END IF;
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER invoices_guard BEFORE INSERT OR UPDATE OR DELETE ON "invoices"
	FOR EACH ROW EXECUTE FUNCTION invoices_guard();
--> statement-breakpoint
-- The lines of an issued Invoice are never changed, removed or added to.
CREATE FUNCTION invoice_lines_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	-- Waits for an Issue that is under way, so that no line slips onto the Invoice beside it.
	PERFORM FROM invoices WHERE
		(TG_OP <> 'INSERT' AND id = OLD.invoice_id) OR (TG_OP <> 'DELETE' AND id = NEW.invoice_id)
		FOR SHARE;
	IF EXISTS (
		SELECT FROM invoices WHERE state = 'issued' AND (
			(TG_OP <> 'INSERT' AND id = OLD.invoice_id) OR (TG_OP <> 'DELETE' AND id = NEW.invoice_id)
		)
	) THEN
		RAISE EXCEPTION 'the lines of an issued Invoice cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	IF TG_OP = 'DELETE' THEN
		RETURN OLD;
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER invoice_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON "invoice_lines"
	FOR EACH ROW EXECUTE FUNCTION invoice_lines_guard();
--> statement-breakpoint
-- The default Tariff, with gross prices. Its name is never printed.
INSERT INTO "tariffs" ("name", "price_kind", "is_default") VALUES ('Standardtarif', 'gross', true);
--> statement-breakpoint
-- The Operator's master data: one row, filled in on the settings form.
INSERT INTO "operator" DEFAULT VALUES;
