CREATE TYPE "public"."billing_mode" AS ENUM('invoiced', 'receiptOnly');--> statement-breakpoint
CREATE TYPE "public"."charging_receipt_state" AS ENUM('draft', 'issued');--> statement-breakpoint
CREATE TYPE "public"."customer_kind" AS ENUM('private', 'business');--> statement-breakpoint
CREATE TYPE "public"."delivery_channel" AS ENUM('email', 'download');--> statement-breakpoint
CREATE TYPE "public"."delivery_outcome" AS ENUM('accepted', 'failed');--> statement-breakpoint
CREATE TYPE "public"."invoice_state" AS ENUM('draft', 'issued');--> statement-breakpoint
CREATE TYPE "public"."metering_statement" AS ENUM('signedRecords', 'conformityAssessedMeter', 'notStated');--> statement-breakpoint
CREATE TYPE "public"."price_kind" AS ENUM('gross', 'net');--> statement-breakpoint
CREATE SEQUENCE "public"."customer_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 10001 CACHE 1;--> statement-breakpoint
CREATE TABLE "assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"authorization_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"billing_mode" "billing_mode" NOT NULL,
	"tariff_id" uuid,
	"valid_from" date NOT NULL,
	"valid_to" date,
	"cost_basis_method" text,
	"vehicle_reference" text DEFAULT '' NOT NULL,
	"employer_name" text DEFAULT '' NOT NULL,
	"employer_address" text DEFAULT '' NOT NULL,
	CONSTRAINT "assignments_period_check" CHECK ("assignments"."valid_to" IS NULL OR "assignments"."valid_to" >= "assignments"."valid_from"),
	CONSTRAINT "assignments_cost_basis_check" CHECK (("assignments"."billing_mode" = 'invoiced') = ("assignments"."cost_basis_method" IS NULL)),
	CONSTRAINT "assignments_tariff_check" CHECK ("assignments"."billing_mode" = 'invoiced' OR "assignments"."tariff_id" IS NULL),
	CONSTRAINT "assignments_receipt_details_check" CHECK ("assignments"."billing_mode" <> 'invoiced' OR ("assignments"."vehicle_reference" = '' AND "assignments"."employer_name" = '' AND "assignments"."employer_address" = ''))
);
--> statement-breakpoint
CREATE TABLE "authorizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"citrineos_id" integer NOT NULL,
	"token_value" text NOT NULL,
	"token_type" text,
	"status" text,
	"citrineos_name" text,
	"operator_label" text,
	CONSTRAINT "authorizations_citrineos_id_unique" UNIQUE("citrineos_id"),
	CONSTRAINT "authorizations_operator_label_check" CHECK ("authorizations"."operator_label" IS NULL OR ("authorizations"."operator_label" <> '' AND "authorizations"."operator_label" = btrim("authorizations"."operator_label")))
);
--> statement-breakpoint
CREATE TABLE "charging_receipt_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"charging_receipt_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"released" boolean DEFAULT false NOT NULL,
	"position" integer,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"station_name" text,
	"evse_id" text,
	"evse_number" integer,
	"label" text,
	"meter_start_wh" integer,
	"meter_stop_wh" integer,
	"quantity" numeric(12, 3),
	"unit_code" text,
	"unit_price" numeric(10, 4),
	"amount_cents" integer,
	CONSTRAINT "charging_receipt_lines_amount_check" CHECK (("charging_receipt_lines"."unit_price" IS NULL) = ("charging_receipt_lines"."amount_cents" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "charging_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid NOT NULL,
	"state" charging_receipt_state DEFAULT 'draft' NOT NULL,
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
	"language" text,
	"issuer" jsonb,
	"logo_id" uuid,
	"customer" jsonb,
	"vehicle_reference" text,
	"employer_name" text,
	"employer_address" text,
	"cost_basis" jsonb,
	"stations" jsonb,
	"total_cents" integer,
	"overrides_used" jsonb,
	"pdf" "bytea",
	"pdf_sha256" text,
	"replaces_charging_receipt_id" uuid,
	"withdrawn_at" timestamp with time zone,
	"withdrawn_by" uuid,
	"withdrawal_reason" text,
	CONSTRAINT "charging_receipts_number_unique" UNIQUE("number"),
	CONSTRAINT "charging_receipts_replaces_charging_receipt_id_unique" UNIQUE("replaces_charging_receipt_id"),
	CONSTRAINT "charging_receipts_withdrawal_check" CHECK (num_nonnulls("charging_receipts"."withdrawn_at", "charging_receipts"."withdrawn_by", "charging_receipts"."withdrawal_reason") IN (0, 3)
        AND ("charging_receipts"."withdrawal_reason" IS NULL OR btrim("charging_receipts"."withdrawal_reason") <> '')
        AND ("charging_receipts"."state" = 'issued' OR num_nonnulls("charging_receipts"."withdrawn_at", "charging_receipts"."replaces_charging_receipt_id") = 0)
        AND "charging_receipts"."replaces_charging_receipt_id" <> "charging_receipts"."id"),
	CONSTRAINT "charging_receipts_period_check" CHECK ("charging_receipts"."period_to" >= "charging_receipts"."period_from"),
	CONSTRAINT "charging_receipts_language_check" CHECK ("charging_receipts"."language" IN ('de', 'en')),
	CONSTRAINT "charging_receipts_state_check" CHECK (CASE "charging_receipts"."state"
        WHEN 'draft' THEN num_nonnulls("charging_receipts"."number", "charging_receipts"."issued_on", "charging_receipts"."issued_at", "charging_receipts"."issued_by", "charging_receipts"."jurisdiction", "charging_receipts"."time_zone", "charging_receipts"."currency", "charging_receipts"."language", "charging_receipts"."issuer", "charging_receipts"."logo_id", "charging_receipts"."customer", "charging_receipts"."vehicle_reference", "charging_receipts"."employer_name", "charging_receipts"."employer_address", "charging_receipts"."cost_basis", "charging_receipts"."stations", "charging_receipts"."total_cents", "charging_receipts"."overrides_used", "charging_receipts"."pdf", "charging_receipts"."pdf_sha256") = 0
        ELSE num_nulls("charging_receipts"."number", "charging_receipts"."issued_on", "charging_receipts"."issued_at", "charging_receipts"."issued_by", "charging_receipts"."jurisdiction", "charging_receipts"."time_zone", "charging_receipts"."currency", "charging_receipts"."language", "charging_receipts"."issuer", "charging_receipts"."customer", "charging_receipts"."vehicle_reference", "charging_receipts"."employer_name", "charging_receipts"."employer_address", "charging_receipts"."cost_basis", "charging_receipts"."stations", "charging_receipts"."overrides_used", "charging_receipts"."pdf", "charging_receipts"."pdf_sha256") = 0
      END)
);
--> statement-breakpoint
CREATE TABLE "cost_basis_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid NOT NULL,
	"valid_from" date NOT NULL,
	"method" text NOT NULL,
	CONSTRAINT "cost_basis_changes_day_key" UNIQUE("assignment_id","valid_from")
);
--> statement-breakpoint
CREATE TABLE "customers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_number" integer DEFAULT nextval('customer_number_seq') NOT NULL,
	"kind" "customer_kind" NOT NULL,
	"name" text NOT NULL,
	"contact_person" text DEFAULT '' NOT NULL,
	"street" text DEFAULT '' NOT NULL,
	"postal_code" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"country" text DEFAULT '' NOT NULL,
	"email" text,
	"default_billing_mode" "billing_mode" DEFAULT 'invoiced' NOT NULL,
	"tax_identifiers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"customer_reference" text DEFAULT '' NOT NULL,
	"document_language" text DEFAULT 'de' NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "customers_customer_number_unique" UNIQUE("customer_number"),
	CONSTRAINT "customers_document_language_check" CHECK ("customers"."document_language" IN ('de', 'en')),
	CONSTRAINT "customers_business_only_check" CHECK ("customers"."kind" = 'business' OR ("customers"."contact_person" = '' AND "customers"."tax_identifiers" = '[]'::jsonb)),
	CONSTRAINT "customers_email_check" CHECK ("customers"."email" IS NULL OR "customers"."email" <> '')
);
--> statement-breakpoint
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
CREATE TABLE "discrepancies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_line_id" uuid,
	"charging_receipt_line_id" uuid,
	"cause" text NOT NULL,
	"field" text NOT NULL,
	"old_value" jsonb,
	"new_value" jsonb,
	"raised_at" timestamp with time zone NOT NULL,
	"acknowledged_at" timestamp with time zone,
	"acknowledged_by" uuid,
	"acknowledgement_note" text DEFAULT '' NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "discrepancies_line_check" CHECK (num_nonnulls("discrepancies"."invoice_line_id", "discrepancies"."charging_receipt_line_id") = 1),
	CONSTRAINT "discrepancies_cause_check" CHECK ("discrepancies"."cause" IN ('sync', 'assignment', 'householdPrice')),
	CONSTRAINT "discrepancies_acknowledgement_check" CHECK (("discrepancies"."acknowledged_at" IS NULL) = ("discrepancies"."acknowledged_by" IS NULL) AND ("discrepancies"."acknowledgement_note" = '' OR "discrepancies"."acknowledged_at" IS NOT NULL))
);
--> statement-breakpoint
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
CREATE TABLE "document_stubs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"number" text NOT NULL,
	"kind" text NOT NULL,
	"issued_on" date NOT NULL,
	"customer_number" integer NOT NULL,
	"purged_by" uuid NOT NULL,
	"purged_at" timestamp with time zone NOT NULL,
	CONSTRAINT "document_stubs_number_unique" UNIQUE("number"),
	CONSTRAINT "document_stubs_kind_check" CHECK ("document_stubs"."kind" IN ('invoice', 'cancellationInvoice', 'chargingReceipt'))
);
--> statement-breakpoint
CREATE TABLE "exemptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"authorization_id" uuid NOT NULL,
	"valid_from" date NOT NULL,
	"valid_to" date,
	CONSTRAINT "exemptions_period_check" CHECK ("exemptions"."valid_to" IS NULL OR "exemptions"."valid_to" >= "exemptions"."valid_from")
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
CREATE TABLE "invoice_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"released" boolean DEFAULT false NOT NULL,
	"position" integer,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"station_name" text,
	"evse_id" text,
	"evse_number" integer,
	"label" text,
	"meter_start_wh" integer,
	"meter_stop_wh" integer,
	"quantity" numeric(12, 3),
	"unit_code" text,
	"unit_price" numeric(10, 4),
	"flat_fee_cents" integer,
	"price_version_id" uuid,
	"vat_category" text,
	"vat_rate_basis_points" integer,
	"amount_cents" integer
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"customer_id" uuid NOT NULL,
	"state" "invoice_state" DEFAULT 'draft' NOT NULL,
	"period_from" date NOT NULL,
	"period_to" date NOT NULL,
	"requested_from" date,
	"requested_to" date,
	"created_at" timestamp with time zone NOT NULL,
	"cancels_invoice_id" uuid,
	"cancellation_reason" text,
	"paid_on" date,
	"payment_note" text DEFAULT '' NOT NULL,
	"number" text,
	"issued_on" date,
	"issued_at" timestamp with time zone,
	"issued_by" uuid,
	"jurisdiction" text,
	"time_zone" text,
	"currency" text,
	"language" text,
	"tax_regime" text,
	"price_kind" "price_kind",
	"seller" jsonb,
	"logo_id" uuid,
	"payment_term_days" integer,
	"due_on" date,
	"stations" jsonb,
	"buyer" jsonb,
	"total_gross_cents" integer,
	"total_vat_cents" integer,
	"total_net_cents" integer,
	"vat_breakdown" jsonb,
	"overrides_used" jsonb,
	"pdf" "bytea",
	"pdf_sha256" text,
	CONSTRAINT "invoices_cancels_invoice_id_unique" UNIQUE("cancels_invoice_id"),
	CONSTRAINT "invoices_number_unique" UNIQUE("number"),
	CONSTRAINT "invoices_period_check" CHECK ("invoices"."period_to" >= "invoices"."period_from"),
	CONSTRAINT "invoices_language_check" CHECK ("invoices"."language" IN ('de', 'en')),
	CONSTRAINT "invoices_requested_period_check" CHECK (("invoices"."requested_from" IS NULL) = ("invoices"."requested_to" IS NULL) AND "invoices"."requested_to" >= "invoices"."requested_from"),
	CONSTRAINT "invoices_state_check" CHECK (CASE "invoices"."state"
        WHEN 'draft' THEN num_nonnulls("invoices"."number", "invoices"."issued_on", "invoices"."issued_at", "invoices"."issued_by", "invoices"."jurisdiction", "invoices"."time_zone", "invoices"."currency", "invoices"."language", "invoices"."tax_regime", "invoices"."seller", "invoices"."logo_id", "invoices"."payment_term_days", "invoices"."due_on", "invoices"."stations", "invoices"."buyer", "invoices"."total_gross_cents", "invoices"."total_vat_cents", "invoices"."total_net_cents", "invoices"."vat_breakdown", "invoices"."overrides_used", "invoices"."pdf", "invoices"."pdf_sha256") = 0
        ELSE num_nulls("invoices"."number", "invoices"."issued_on", "invoices"."issued_at", "invoices"."issued_by", "invoices"."jurisdiction", "invoices"."time_zone", "invoices"."currency", "invoices"."language", "invoices"."tax_regime", "invoices"."price_kind", "invoices"."seller", "invoices"."buyer", "invoices"."total_gross_cents", "invoices"."total_vat_cents", "invoices"."total_net_cents", "invoices"."vat_breakdown", "invoices"."pdf", "invoices"."pdf_sha256") = 0
      END),
	CONSTRAINT "invoices_cancellation_check" CHECK (("invoices"."cancels_invoice_id" IS NULL) = ("invoices"."cancellation_reason" IS NULL) AND "invoices"."cancels_invoice_id" <> "invoices"."id"),
	CONSTRAINT "invoices_payment_check" CHECK (("invoices"."paid_on" IS NULL OR ("invoices"."state" = 'issued' AND "invoices"."cancels_invoice_id" IS NULL)) AND ("invoices"."payment_note" = '' OR "invoices"."paid_on" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE "login_attempts" (
	"state" text PRIMARY KEY NOT NULL,
	"code_verifier" text NOT NULL,
	"nonce" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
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
CREATE TABLE "operator" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"company_name" text DEFAULT '' NOT NULL,
	"name_line_2" text DEFAULT '' NOT NULL,
	"street" text DEFAULT '' NOT NULL,
	"postal_code" text DEFAULT '' NOT NULL,
	"city" text DEFAULT '' NOT NULL,
	"country" text DEFAULT '' NOT NULL,
	"tax_identifiers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"email" text DEFAULT '' NOT NULL,
	"phone" text DEFAULT '' NOT NULL,
	"website" text DEFAULT '' NOT NULL,
	"logo_id" uuid,
	"account_holder" text DEFAULT '' NOT NULL,
	"iban" text DEFAULT '' NOT NULL,
	"bic" text DEFAULT '' NOT NULL,
	"bank_name" text DEFAULT '' NOT NULL,
	"payment_term_days" integer DEFAULT 14,
	"footer_texts" jsonb DEFAULT '{"de":"","en":""}'::jsonb NOT NULL,
	"email_reply_to" text DEFAULT '' NOT NULL,
	"email_bcc" text DEFAULT '' NOT NULL,
	"email_signatures" jsonb DEFAULT '{"de":"","en":""}'::jsonb NOT NULL,
	CONSTRAINT "operator_single_row_check" CHECK ("operator"."id"),
	CONSTRAINT "operator_payment_term_check" CHECK ("operator"."payment_term_days" >= 0)
);
--> statement-breakpoint
CREATE TABLE "overrides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"series" text NOT NULL,
	"valid_from" date NOT NULL,
	"value" integer NOT NULL,
	"reason" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"removed_by" uuid,
	"removed_at" timestamp with time zone,
	CONSTRAINT "overrides_value_check" CHECK ("overrides"."value" >= 0),
	CONSTRAINT "overrides_reason_check" CHECK (btrim("overrides"."reason") <> ''),
	CONSTRAINT "overrides_removal_check" CHECK (("overrides"."removed_by" IS NULL) = ("overrides"."removed_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "price_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tariff_id" uuid NOT NULL,
	"valid_from" date NOT NULL,
	"energy_price" numeric(10, 4) NOT NULL,
	"flat_fee_cents" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "price_versions_price_check" CHECK ("price_versions"."energy_price" >= 0),
	CONSTRAINT "price_versions_flat_fee_check" CHECK ("price_versions"."flat_fee_cents" >= 0)
);
--> statement-breakpoint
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
CREATE TABLE "retention_horizon" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"years" integer NOT NULL,
	CONSTRAINT "retention_horizon_single_row_check" CHECK ("retention_horizon"."id"),
	CONSTRAINT "retention_horizon_years_check" CHECK ("retention_horizon"."years" BETWEEN 0 AND 99)
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"id_token" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"citrineos_id" integer NOT NULL,
	"name" text NOT NULL,
	"protocol" text,
	"metering_statement" "metering_statement" DEFAULT 'notStated' NOT NULL,
	"metering_statement_changed_by" uuid,
	"metering_statement_changed_at" timestamp with time zone,
	CONSTRAINT "stations_citrineos_id_unique" UNIQUE("citrineos_id"),
	CONSTRAINT "stations_metering_statement_change_check" CHECK (num_nulls("stations"."metering_statement_changed_by", "stations"."metering_statement_changed_at") IN (0, 2))
);
--> statement-breakpoint
CREATE TABLE "sync_status" (
	"id" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"last_success_at" timestamp with time zone,
	"problem" jsonb,
	CONSTRAINT "sync_status_single_row_check" CHECK ("sync_status"."id")
);
--> statement-breakpoint
CREATE TABLE "tariffs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"price_kind" "price_kind" NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	CONSTRAINT "tariffs_default_not_archived_check" CHECK (NOT ("tariffs"."is_default" AND "tariffs"."archived"))
);
--> statement-breakpoint
CREATE TABLE "tax_regime_settings" (
	"valid_from" date PRIMARY KEY NOT NULL,
	"tax_regime" text NOT NULL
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
	"citrineos_evse_id" integer,
	"evse_id" text,
	"evse_number" integer,
	"location_name" text,
	"location_street" text,
	"location_postal_code" text,
	"location_city" text,
	"location_country" text,
	CONSTRAINT "transactions_citrineos_id_unique" UNIQUE("citrineos_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"issuer" text NOT NULL,
	"subject" text NOT NULL,
	"display_name" text NOT NULL,
	"email" text,
	"first_login_at" timestamp with time zone NOT NULL,
	"last_login_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_authorization_id_authorizations_id_fk" FOREIGN KEY ("authorization_id") REFERENCES "public"."authorizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_tariff_id_tariffs_id_fk" FOREIGN KEY ("tariff_id") REFERENCES "public"."tariffs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charging_receipt_lines" ADD CONSTRAINT "charging_receipt_lines_charging_receipt_id_charging_receipts_id_fk" FOREIGN KEY ("charging_receipt_id") REFERENCES "public"."charging_receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charging_receipt_lines" ADD CONSTRAINT "charging_receipt_lines_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charging_receipts" ADD CONSTRAINT "charging_receipts_assignment_id_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."assignments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charging_receipts" ADD CONSTRAINT "charging_receipts_issued_by_users_id_fk" FOREIGN KEY ("issued_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charging_receipts" ADD CONSTRAINT "charging_receipts_logo_id_logos_id_fk" FOREIGN KEY ("logo_id") REFERENCES "public"."logos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charging_receipts" ADD CONSTRAINT "charging_receipts_withdrawn_by_users_id_fk" FOREIGN KEY ("withdrawn_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_basis_changes" ADD CONSTRAINT "cost_basis_changes_assignment_id_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."assignments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_charging_receipt_id_charging_receipts_id_fk" FOREIGN KEY ("charging_receipt_id") REFERENCES "public"."charging_receipts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deliveries" ADD CONSTRAINT "deliveries_attempted_by_users_id_fk" FOREIGN KEY ("attempted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discrepancies" ADD CONSTRAINT "discrepancies_invoice_line_id_invoice_lines_id_fk" FOREIGN KEY ("invoice_line_id") REFERENCES "public"."invoice_lines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discrepancies" ADD CONSTRAINT "discrepancies_charging_receipt_line_id_charging_receipt_lines_id_fk" FOREIGN KEY ("charging_receipt_line_id") REFERENCES "public"."charging_receipt_lines"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discrepancies" ADD CONSTRAINT "discrepancies_acknowledged_by_users_id_fk" FOREIGN KEY ("acknowledged_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dismissals" ADD CONSTRAINT "dismissals_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dismissals" ADD CONSTRAINT "dismissals_dismissed_by_users_id_fk" FOREIGN KEY ("dismissed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "dismissals" ADD CONSTRAINT "dismissals_restored_by_users_id_fk" FOREIGN KEY ("restored_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_stubs" ADD CONSTRAINT "document_stubs_purged_by_users_id_fk" FOREIGN KEY ("purged_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exemptions" ADD CONSTRAINT "exemptions_authorization_id_authorizations_id_fk" FOREIGN KEY ("authorization_id") REFERENCES "public"."authorizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "household_prices" ADD CONSTRAINT "household_prices_assignment_id_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."assignments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_price_version_id_price_versions_id_fk" FOREIGN KEY ("price_version_id") REFERENCES "public"."price_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_issued_by_users_id_fk" FOREIGN KEY ("issued_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_logo_id_logos_id_fk" FOREIGN KEY ("logo_id") REFERENCES "public"."logos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "number_counters" ADD CONSTRAINT "number_counters_range_number_ranges_range_fk" FOREIGN KEY ("range") REFERENCES "public"."number_ranges"("range") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "operator" ADD CONSTRAINT "operator_logo_id_logos_id_fk" FOREIGN KEY ("logo_id") REFERENCES "public"."logos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "overrides" ADD CONSTRAINT "overrides_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "overrides" ADD CONSTRAINT "overrides_removed_by_users_id_fk" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "price_versions" ADD CONSTRAINT "price_versions_tariff_id_tariffs_id_fk" FOREIGN KEY ("tariff_id") REFERENCES "public"."tariffs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "releases" ADD CONSTRAINT "releases_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "releases" ADD CONSTRAINT "releases_released_by_users_id_fk" FOREIGN KEY ("released_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stations" ADD CONSTRAINT "stations_metering_statement_changed_by_users_id_fk" FOREIGN KEY ("metering_statement_changed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_authorization_id_authorizations_id_fk" FOREIGN KEY ("authorization_id") REFERENCES "public"."authorizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assignments_customer_idx" ON "assignments" USING btree ("customer_id");--> statement-breakpoint
CREATE INDEX "assignments_authorization_idx" ON "assignments" USING btree ("authorization_id");--> statement-breakpoint
CREATE INDEX "charging_receipt_lines_receipt_idx" ON "charging_receipt_lines" USING btree ("charging_receipt_id");--> statement-breakpoint
CREATE UNIQUE INDEX "charging_receipt_lines_holds_transaction_key" ON "charging_receipt_lines" USING btree ("transaction_id") WHERE NOT "charging_receipt_lines"."released";--> statement-breakpoint
CREATE INDEX "charging_receipts_assignment_idx" ON "charging_receipts" USING btree ("assignment_id");--> statement-breakpoint
CREATE INDEX "deliveries_invoice_idx" ON "deliveries" USING btree ("invoice_id");--> statement-breakpoint
CREATE INDEX "deliveries_charging_receipt_idx" ON "deliveries" USING btree ("charging_receipt_id");--> statement-breakpoint
CREATE INDEX "discrepancies_invoice_line_idx" ON "discrepancies" USING btree ("invoice_line_id");--> statement-breakpoint
CREATE INDEX "discrepancies_charging_receipt_line_idx" ON "discrepancies" USING btree ("charging_receipt_line_id");--> statement-breakpoint
CREATE UNIQUE INDEX "discrepancies_open_invoice_line_key" ON "discrepancies" USING btree ("invoice_line_id","cause","field") WHERE "discrepancies"."ended_at" IS NULL AND "discrepancies"."acknowledged_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "discrepancies_open_charging_receipt_line_key" ON "discrepancies" USING btree ("charging_receipt_line_id","cause","field") WHERE "discrepancies"."ended_at" IS NULL AND "discrepancies"."acknowledged_at" IS NULL;--> statement-breakpoint
CREATE INDEX "dismissals_transaction_idx" ON "dismissals" USING btree ("transaction_id");--> statement-breakpoint
CREATE UNIQUE INDEX "dismissals_one_in_force_key" ON "dismissals" USING btree ("transaction_id") WHERE "dismissals"."restored_at" IS NULL;--> statement-breakpoint
CREATE INDEX "exemptions_authorization_idx" ON "exemptions" USING btree ("authorization_id");--> statement-breakpoint
CREATE INDEX "invoice_lines_invoice_idx" ON "invoice_lines" USING btree ("invoice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_lines_holds_transaction_key" ON "invoice_lines" USING btree ("transaction_id") WHERE NOT "invoice_lines"."released";--> statement-breakpoint
CREATE INDEX "invoices_customer_idx" ON "invoices" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "overrides_one_in_force_key" ON "overrides" USING btree ("series","valid_from") WHERE "overrides"."removed_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "price_versions_tariff_valid_from_key" ON "price_versions" USING btree ("tariff_id","valid_from");--> statement-breakpoint
CREATE UNIQUE INDEX "releases_readings_key" ON "releases" USING btree ("transaction_id","meter_start_wh","meter_stop_wh");--> statement-breakpoint
CREATE INDEX "sessions_expires_at_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "tariffs_one_default_key" ON "tariffs" USING btree ("is_default") WHERE "tariffs"."is_default";--> statement-breakpoint
CREATE INDEX "transactions_authorization_started_idx" ON "transactions" USING btree ("authorization_id","started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "users_issuer_subject_key" ON "users" USING btree ("issuer","subject");--> statement-breakpoint
-- What follows is written by hand: Drizzle does not describe triggers or rows.

-- A Purge is the one act that deletes what is otherwise kept for good (ADR
-- 0010): an issued document with its lines and Deliveries, and the dismissals
-- and releases of a Transaction it removes. The guards below refuse every
-- other delete: each of these tables guards deletes through a trigger of its
-- own, which stands aside only inside a transaction that declared itself a
-- Purge (`citrineos_billing.purging`, set for that transaction alone).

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
-- The periods of all Assignments and Exemptions of one Authorization never
-- overlap: on any day an Authorization is assigned, exempt, or neither
-- (spec section 2.3). One function guards both tables.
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
--> statement-breakpoint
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
-- A Price Version is never changed once a line of an issued Invoice was priced
-- with it (spec section 2.5). Only Issue sets the Price Version of a line, and
-- the foreign key of the line already keeps the Price Version from being deleted.
CREATE FUNCTION price_versions_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF EXISTS (SELECT FROM invoice_lines WHERE price_version_id = OLD.id) THEN
		RAISE EXCEPTION 'a Price Version that priced an issued Invoice cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER price_versions_guard BEFORE UPDATE ON "price_versions"
	FOR EACH ROW EXECUTE FUNCTION price_versions_guard();
--> statement-breakpoint
-- Exactly one Tariff is the default at all times. The unique index allows at
-- most one; this refuses a commit that leaves none. It is checked at commit,
-- so that the default can move from one Tariff to another within a transaction.
CREATE FUNCTION tariffs_one_default() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF (SELECT count(*) FROM tariffs WHERE is_default) <> 1 THEN
		RAISE EXCEPTION 'exactly one Tariff is the default' USING ERRCODE = 'restrict_violation';
	END IF;
	RETURN NULL;
END $$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER tariffs_one_default AFTER INSERT OR UPDATE OR DELETE ON "tariffs"
	DEFERRABLE INITIALLY DEFERRED
	FOR EACH ROW EXECUTE FUNCTION tariffs_one_default();
--> statement-breakpoint
-- An issued Invoice and its stored PDF are never changed or deleted; only its
-- payment status, a record beside the document, can change. An Invoice starts
-- as a Draft and is issued only with lines that are all frozen. A Cancellation
-- Invoice names an issued Invoice that is not itself a Cancellation Invoice,
-- for good, and is issued only once the lines of that Invoice are released
-- (spec sections 2.10 and 5.5).
-- A frozen line need not hold a VAT rate: under a Tax Regime without VAT there
-- is none.
CREATE FUNCTION invoices_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	kept invoices;
BEGIN
	IF TG_OP = 'INSERT' THEN
		IF NEW.state = 'issued' THEN
			RAISE EXCEPTION 'an Invoice is issued from a Draft' USING ERRCODE = 'restrict_violation';
		END IF;
		IF NEW.cancels_invoice_id IS NOT NULL AND NOT EXISTS (
			SELECT FROM invoices
			WHERE id = NEW.cancels_invoice_id AND state = 'issued' AND cancels_invoice_id IS NULL
		) THEN
			RAISE EXCEPTION 'only an issued Invoice that is no Cancellation Invoice can be cancelled' USING ERRCODE = 'restrict_violation';
		END IF;
		RETURN NEW;
	END IF;
	IF OLD.state = 'issued' THEN
		IF TG_OP = 'UPDATE' THEN
			kept := OLD;
			kept.paid_on := NEW.paid_on;
			kept.payment_note := NEW.payment_note;
			IF kept IS NOT DISTINCT FROM NEW THEN
				RETURN NEW;
			END IF;
		END IF;
		RAISE EXCEPTION 'an issued Invoice cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	IF TG_OP = 'DELETE' THEN
		RETURN OLD;
	END IF;
	IF NEW.cancels_invoice_id IS DISTINCT FROM OLD.cancels_invoice_id THEN
		RAISE EXCEPTION 'what an Invoice cancels cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	IF NEW.state = 'issued' THEN
		IF NOT EXISTS (SELECT FROM invoice_lines WHERE invoice_id = NEW.id) THEN
			RAISE EXCEPTION 'an Invoice without lines cannot be issued' USING ERRCODE = 'restrict_violation';
		END IF;
		IF EXISTS (
			SELECT FROM invoice_lines WHERE invoice_id = NEW.id AND num_nulls(
				position, started_at, ended_at, station_name, label, meter_start_wh, meter_stop_wh,
				quantity, unit_code, unit_price, flat_fee_cents, price_version_id, vat_category,
				amount_cents
			) > 0
		) THEN
			RAISE EXCEPTION 'an Invoice cannot be issued before every line is frozen' USING ERRCODE = 'restrict_violation';
		END IF;
		IF NEW.cancels_invoice_id IS NOT NULL AND EXISTS (
			SELECT FROM invoice_lines WHERE invoice_id = NEW.cancels_invoice_id AND NOT released
		) THEN
			RAISE EXCEPTION 'a Cancellation Invoice cannot be issued before the lines of the Invoice are released' USING ERRCODE = 'restrict_violation';
		END IF;
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER invoices_guard BEFORE INSERT OR UPDATE ON "invoices"
	FOR EACH ROW EXECUTE FUNCTION invoices_guard();
--> statement-breakpoint
CREATE TRIGGER invoices_guard_delete BEFORE DELETE ON "invoices"
	FOR EACH ROW WHEN (current_setting('citrineos_billing.purging', true) IS DISTINCT FROM 'on')
	EXECUTE FUNCTION invoices_guard();
--> statement-breakpoint
-- The lines of an issued Invoice are never changed, removed or added to, but
-- for one thing: a line is released, once and for good, when a Cancellation
-- Invoice names its Invoice. Apart from that, exactly the lines of a
-- Cancellation Invoice are released, from the start.
CREATE FUNCTION invoice_lines_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	kept invoice_lines;
BEGIN
	-- Waits for an Issue that is under way, so that no line slips onto the Invoice beside it.
	PERFORM FROM invoices WHERE
		(TG_OP <> 'INSERT' AND id = OLD.invoice_id) OR (TG_OP <> 'DELETE' AND id = NEW.invoice_id)
		FOR SHARE;
	IF TG_OP = 'UPDATE' AND NEW.released AND NOT OLD.released THEN
		kept := OLD;
		kept.released := true;
		IF kept IS DISTINCT FROM NEW OR NOT EXISTS (
			SELECT FROM invoices AS original
			JOIN invoices AS cancellation ON cancellation.cancels_invoice_id = original.id
			WHERE original.id = OLD.invoice_id AND original.state = 'issued'
		) THEN
			RAISE EXCEPTION 'a line is released only by the cancellation of its Invoice' USING ERRCODE = 'restrict_violation';
		END IF;
		RETURN NEW;
	END IF;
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
	IF TG_OP = 'UPDATE' AND NEW.released <> OLD.released THEN
		RAISE EXCEPTION 'a released line cannot hold its Transaction again' USING ERRCODE = 'restrict_violation';
	END IF;
	IF TG_OP = 'INSERT' AND NEW.released <> EXISTS (
		SELECT FROM invoices WHERE id = NEW.invoice_id AND cancels_invoice_id IS NOT NULL
	) THEN
		RAISE EXCEPTION 'exactly the lines of a Cancellation Invoice are released from the start' USING ERRCODE = 'restrict_violation';
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER invoice_lines_guard BEFORE INSERT OR UPDATE ON "invoice_lines"
	FOR EACH ROW EXECUTE FUNCTION invoice_lines_guard();
--> statement-breakpoint
CREATE TRIGGER invoice_lines_guard_delete BEFORE DELETE ON "invoice_lines"
	FOR EACH ROW WHEN (current_setting('citrineos_billing.purging', true) IS DISTINCT FROM 'on')
	EXECUTE FUNCTION invoice_lines_guard();
--> statement-breakpoint
-- An issued Charging Receipt and its stored PDF are never changed or deleted,
-- but for one thing: the record of its Withdrawal is added, once and for good
-- (spec sections 2.10 and 5.6, ADR 0006). A replacement names, from its Issue
-- on, a withdrawn Charging Receipt of its Assignment and Receipt Period.
CREATE FUNCTION charging_receipts_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	kept charging_receipts;
BEGIN
	IF TG_OP = 'INSERT' THEN
		IF NEW.state = 'issued' THEN
			RAISE EXCEPTION 'a Charging Receipt is issued from a Draft' USING ERRCODE = 'restrict_violation';
		END IF;
		IF NOT EXISTS (
			SELECT FROM assignments WHERE id = NEW.assignment_id AND billing_mode = 'receiptOnly'
		) THEN
			RAISE EXCEPTION 'a Charging Receipt covers a receipt-only Assignment' USING ERRCODE = 'restrict_violation';
		END IF;
		RETURN NEW;
	END IF;
	IF OLD.state = 'issued' THEN
		IF TG_OP = 'UPDATE' AND OLD.withdrawn_at IS NULL AND NEW.withdrawn_at IS NOT NULL THEN
			kept := OLD;
			kept.withdrawn_at := NEW.withdrawn_at;
			kept.withdrawn_by := NEW.withdrawn_by;
			kept.withdrawal_reason := NEW.withdrawal_reason;
			IF kept IS NOT DISTINCT FROM NEW THEN
				RETURN NEW;
			END IF;
		END IF;
		RAISE EXCEPTION 'an issued Charging Receipt cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	IF TG_OP = 'DELETE' THEN
		RETURN OLD;
	END IF;
	IF NEW.assignment_id IS DISTINCT FROM OLD.assignment_id THEN
		RAISE EXCEPTION 'the Assignment of a Charging Receipt cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	IF NEW.state = 'issued' THEN
		IF NOT EXISTS (SELECT FROM charging_receipt_lines WHERE charging_receipt_id = NEW.id) THEN
			RAISE EXCEPTION 'a Charging Receipt without lines cannot be issued' USING ERRCODE = 'restrict_violation';
		END IF;
		IF EXISTS (
			SELECT FROM charging_receipt_lines WHERE charging_receipt_id = NEW.id AND num_nulls(
				position, started_at, station_name, label, meter_start_wh, meter_stop_wh, quantity,
				unit_code
			) > 0
		) THEN
			RAISE EXCEPTION 'a Charging Receipt cannot be issued before every line is frozen' USING ERRCODE = 'restrict_violation';
		END IF;
		IF NEW.replaces_charging_receipt_id IS NOT NULL AND NOT EXISTS (
			SELECT FROM charging_receipts
			WHERE id = NEW.replaces_charging_receipt_id AND withdrawn_at IS NOT NULL
				AND assignment_id = NEW.assignment_id
				AND period_from = NEW.period_from AND period_to = NEW.period_to
		) THEN
			RAISE EXCEPTION 'a Charging Receipt replaces a withdrawn one of its Assignment and Receipt Period' USING ERRCODE = 'restrict_violation';
		END IF;
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER charging_receipts_guard BEFORE INSERT OR UPDATE ON "charging_receipts"
	FOR EACH ROW EXECUTE FUNCTION charging_receipts_guard();
--> statement-breakpoint
CREATE TRIGGER charging_receipts_guard_delete BEFORE DELETE ON "charging_receipts"
	FOR EACH ROW WHEN (current_setting('citrineos_billing.purging', true) IS DISTINCT FROM 'on')
	EXECUTE FUNCTION charging_receipts_guard();
--> statement-breakpoint
-- The lines of an issued Charging Receipt are never changed, removed or added
-- to, but for one thing: a line is released, once and for good, when its
-- Charging Receipt is withdrawn. No other line is ever released.
CREATE FUNCTION charging_receipt_lines_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	kept charging_receipt_lines;
BEGIN
	-- Waits for an Issue that is under way, so that no line slips onto the Charging Receipt beside it.
	PERFORM FROM charging_receipts WHERE
		(TG_OP <> 'INSERT' AND id = OLD.charging_receipt_id) OR (TG_OP <> 'DELETE' AND id = NEW.charging_receipt_id)
		FOR SHARE;
	IF TG_OP = 'UPDATE' AND NEW.released AND NOT OLD.released THEN
		kept := OLD;
		kept.released := true;
		IF kept IS DISTINCT FROM NEW OR NOT EXISTS (
			SELECT FROM charging_receipts
			WHERE id = OLD.charging_receipt_id AND state = 'issued' AND withdrawn_at IS NOT NULL
		) THEN
			RAISE EXCEPTION 'a line is released only by the Withdrawal of its Charging Receipt' USING ERRCODE = 'restrict_violation';
		END IF;
		RETURN NEW;
	END IF;
	IF EXISTS (
		SELECT FROM charging_receipts WHERE state = 'issued' AND (
			(TG_OP <> 'INSERT' AND id = OLD.charging_receipt_id) OR (TG_OP <> 'DELETE' AND id = NEW.charging_receipt_id)
		)
	) THEN
		RAISE EXCEPTION 'the lines of an issued Charging Receipt cannot be changed' USING ERRCODE = 'restrict_violation';
	END IF;
	IF TG_OP = 'DELETE' THEN
		RETURN OLD;
	END IF;
	IF NEW.released THEN
		RAISE EXCEPTION 'a line is released only by the Withdrawal of its Charging Receipt' USING ERRCODE = 'restrict_violation';
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER charging_receipt_lines_guard BEFORE INSERT OR UPDATE ON "charging_receipt_lines"
	FOR EACH ROW EXECUTE FUNCTION charging_receipt_lines_guard();
--> statement-breakpoint
CREATE TRIGGER charging_receipt_lines_guard_delete BEFORE DELETE ON "charging_receipt_lines"
	FOR EACH ROW WHEN (current_setting('citrineos_billing.purging', true) IS DISTINCT FROM 'on')
	EXECUTE FUNCTION charging_receipt_lines_guard();
--> statement-breakpoint
-- A Transaction is on an Invoice or on a Charging Receipt, never both (spec
-- section 2.10): a line that holds a Transaction is refused while a line of
-- the other kind of document holds it. Two lines that arrive in the same
-- moment wait for each other, so that neither misses the other.
CREATE FUNCTION transaction_on_one_kind_of_document() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
	held boolean;
BEGIN
	IF NEW.released THEN
		RETURN NEW;
	END IF;
	PERFORM pg_advisory_xact_lock(hashtextextended('transaction on a document ' || NEW.transaction_id::text, 0));
	IF TG_TABLE_NAME = 'invoice_lines' THEN
		held := EXISTS (
			SELECT FROM charging_receipt_lines WHERE transaction_id = NEW.transaction_id AND NOT released
		);
	ELSE
		held := EXISTS (
			SELECT FROM invoice_lines WHERE transaction_id = NEW.transaction_id AND NOT released
		);
	END IF;
	IF held THEN
		RAISE EXCEPTION 'a Transaction is on an Invoice or on a Charging Receipt, never both'
			USING ERRCODE = 'unique_violation', CONSTRAINT = 'transaction_on_one_kind_of_document';
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER invoice_lines_one_kind_of_document BEFORE INSERT OR UPDATE OF transaction_id, released ON "invoice_lines"
	FOR EACH ROW EXECUTE FUNCTION transaction_on_one_kind_of_document();
--> statement-breakpoint
CREATE TRIGGER charging_receipt_lines_one_kind_of_document BEFORE INSERT OR UPDATE OF transaction_id, released ON "charging_receipt_lines"
	FOR EACH ROW EXECUTE FUNCTION transaction_on_one_kind_of_document();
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
CREATE TRIGGER dismissals_guard BEFORE UPDATE ON "dismissals"
	FOR EACH ROW EXECUTE FUNCTION dismissals_guard();
--> statement-breakpoint
CREATE TRIGGER dismissals_guard_delete BEFORE DELETE ON "dismissals"
	FOR EACH ROW WHEN (current_setting('citrineos_billing.purging', true) IS DISTINCT FROM 'on')
	EXECUTE FUNCTION dismissals_guard();
--> statement-breakpoint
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
CREATE TRIGGER releases_guard BEFORE UPDATE ON "releases"
	FOR EACH ROW EXECUTE FUNCTION releases_guard();
--> statement-breakpoint
CREATE TRIGGER releases_guard_delete BEFORE DELETE ON "releases"
	FOR EACH ROW WHEN (current_setting('citrineos_billing.purging', true) IS DISTINCT FROM 'on')
	EXECUTE FUNCTION releases_guard();
--> statement-breakpoint
-- Creating and removing an Override name the User, and an act that names a
-- User is never changed (spec section 2.10): an Override is never deleted,
-- and the only change to it is the one removal.
CREATE FUNCTION overrides_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	IF TG_OP = 'DELETE' THEN
		RAISE EXCEPTION 'an Override cannot be deleted' USING ERRCODE = 'restrict_violation';
	END IF;
	IF OLD.removed_at IS NOT NULL
		OR NEW.removed_at IS NULL
		OR (NEW.id, NEW.series, NEW.valid_from, NEW.value, NEW.reason, NEW.created_by, NEW.created_at)
			IS DISTINCT FROM (OLD.id, OLD.series, OLD.valid_from, OLD.value, OLD.reason, OLD.created_by, OLD.created_at) THEN
		RAISE EXCEPTION 'an Override cannot be changed, only removed once' USING ERRCODE = 'restrict_violation';
	END IF;
	RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER overrides_guard BEFORE UPDATE OR DELETE ON "overrides"
	FOR EACH ROW EXECUTE FUNCTION overrides_guard();
--> statement-breakpoint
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
CREATE TRIGGER deliveries_guard BEFORE INSERT OR UPDATE ON "deliveries"
	FOR EACH ROW EXECUTE FUNCTION deliveries_guard();
--> statement-breakpoint
CREATE TRIGGER deliveries_guard_delete BEFORE DELETE ON "deliveries"
	FOR EACH ROW WHEN (current_setting('citrineos_billing.purging', true) IS DISTINCT FROM 'on')
	EXECUTE FUNCTION deliveries_guard();
--> statement-breakpoint
-- A stub stays for good (spec section 12.4): it is never changed or deleted.
CREATE FUNCTION document_stubs_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'the stub of a purged document cannot be changed or deleted' USING ERRCODE = 'restrict_violation';
END $$;
--> statement-breakpoint
CREATE TRIGGER document_stubs_guard BEFORE UPDATE OR DELETE ON "document_stubs"
	FOR EACH ROW EXECUTE FUNCTION document_stubs_guard();
--> statement-breakpoint
-- The default Tariff, with gross prices. Its name is never printed.
INSERT INTO "tariffs" ("name", "price_kind", "is_default") VALUES ('Standardtarif', 'gross', true);
--> statement-breakpoint
-- The Operator's master data: one row, filled in on the settings form.
INSERT INTO "operator" DEFAULT VALUES;
--> statement-breakpoint
-- The two number ranges with their formats (spec section 5.3).
INSERT INTO "number_ranges" ("range", "prefix", "with_year", "counter_digits") VALUES
	('invoice', 'RE', true, 4),
	('chargingReceipt', 'LB', true, 4);
