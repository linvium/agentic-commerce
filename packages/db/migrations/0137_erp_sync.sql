CREATE TABLE "erp_sync_binding" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_type" text,
	"created_by_id" uuid,
	"updated_by_type" text,
	"updated_by_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"private_metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"environment_id" uuid DEFAULT current_setting('app.environment_id')::uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"api_key_id" uuid NOT NULL,
	"note" text,
	CONSTRAINT "erp_sync_binding_note_length" CHECK (char_length("erp_sync_binding"."note") <= 200)
);
--> statement-breakpoint
ALTER TABLE "erp_sync_binding" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "erp_sync_run" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by_type" text,
	"created_by_id" uuid,
	"updated_by_type" text,
	"updated_by_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"private_metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"environment_id" uuid DEFAULT current_setting('app.environment_id')::uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"profile" text NOT NULL,
	"direction" text NOT NULL,
	"dataset" text NOT NULL,
	"as_of" timestamp with time zone,
	"received" integer NOT NULL,
	"applied" integer NOT NULL,
	"unchanged" integer NOT NULL,
	"rejected" integer NOT NULL,
	"rejected_sample" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"duration_ms" integer NOT NULL,
	"request_id" text NOT NULL,
	CONSTRAINT "erp_sync_run_direction_enum" CHECK ("erp_sync_run"."direction" IN ('push', 'pull'))
);
--> statement-breakpoint
ALTER TABLE "erp_sync_run" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "erp_sync_binding" ADD CONSTRAINT "erp_sync_binding_environment_id_environment_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."environment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_sync_binding" ADD CONSTRAINT "erp_sync_binding_connection_id_integration_connection_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."integration_connection"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_sync_binding" ADD CONSTRAINT "erp_sync_binding_api_key_id_api_key_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_key"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_sync_run" ADD CONSTRAINT "erp_sync_run_environment_id_environment_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."environment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_sync_run" ADD CONSTRAINT "erp_sync_run_connection_id_integration_connection_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."integration_connection"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "ux_erp_sync_binding_key" ON "erp_sync_binding" USING btree ("environment_id","api_key_id");--> statement-breakpoint
CREATE INDEX "ix_erp_sync_binding_connection" ON "erp_sync_binding" USING btree ("environment_id","connection_id");--> statement-breakpoint
CREATE INDEX "ix_erp_sync_run_connection" ON "erp_sync_run" USING btree ("environment_id","connection_id","created_at" desc);--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "erp_sync_binding" AS PERMISSIVE FOR ALL TO public USING (environment_id = (SELECT nullif(current_setting('app.environment_id', true), '')::uuid)) WITH CHECK (environment_id = (SELECT nullif(current_setting('app.environment_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "erp_sync_run" AS PERMISSIVE FOR ALL TO public USING (environment_id = (SELECT nullif(current_setting('app.environment_id', true), '')::uuid)) WITH CHECK (environment_id = (SELECT nullif(current_setting('app.environment_id', true), '')::uuid));--> statement-breakpoint
-- F24 addendum §7: the ERP push sync permissions (catalog growth ships as a new migration, see 0017).
INSERT INTO "permission" ("code", "resource", "action", "scope", "module", "group_key", "name", "description", "implies", "is_sensitive", "is_channel_scoped", "requires_entitlement", "is_grantable_to_users", "sort", "introduced_in_version") VALUES
  ('erp_sync:push', 'erp_sync', 'push', 'environment', 'F24', 'integrations', 'Push erp sync', 'Push ERP data (keys/apps only; `is_grantable_to_users = false`)', ARRAY['erp_sync:read']::text[], false, false, NULL, false, 256, '1.0.0'),
  ('erp_sync:read', 'erp_sync', 'read', 'environment', 'F24', 'integrations', 'Read erp sync', 'Read orders for the ERP (keys/apps only; `is_grantable_to_users = false`)', '{}', false, false, NULL, false, 257, '1.0.0'),
  ('erp_sync:manage', 'erp_sync', 'manage', 'environment', 'F24', 'integrations', 'Manage erp sync', 'Bind ERP API keys and read sync runs', ARRAY['erp_sync:read']::text[], true, false, NULL, true, 258, '1.0.0');--> statement-breakpoint
-- System roles that exist already get the new code the role matrix gives them (F02 §11.3).
INSERT INTO "role_permission" ("organization_id", "role_id", "permission_code")
  SELECT "organization_id", "id", 'erp_sync:manage' FROM "role"
  WHERE "is_system" AND "key" IN ('store_admin', 'developer')
  ON CONFLICT DO NOTHING;
