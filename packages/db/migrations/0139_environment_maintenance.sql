ALTER TABLE "environment" ADD COLUMN "maintenance_auto_ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "environment" ADD COLUMN "maintenance_reminded_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "ix_environment_maintenance" ON "environment" USING btree ("maintenance_auto_ends_at") WHERE "environment"."maintenance_auto_ends_at" is not null;--> statement-breakpoint
-- F02.14 (BR-F02-57): the gateway answers `MAINTENANCE` with the message and the expected end, so the
-- lookups of 0020 return them too. A changed result needs a new function.
DROP FUNCTION scope_resolution.environment_by_id(uuid);
--> statement-breakpoint
DROP FUNCTION scope_resolution.environment_by_host(text, text);
--> statement-breakpoint
CREATE FUNCTION scope_resolution.environment_by_id(p_environment_id uuid)
RETURNS TABLE (
  id uuid, organization_id uuid, store_id uuid, type text, status text, slug text, region_code text,
  maintenance_message text, maintenance_expected_end_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
  SELECT e.id, e.organization_id, e.store_id, e.type, e.status, e.slug, e.region_code,
         e.maintenance_message, e.maintenance_expected_end_at
  FROM public.environment e
  WHERE e.id = p_environment_id
$$;
--> statement-breakpoint
CREATE FUNCTION scope_resolution.environment_by_host(p_slug text, p_region_code text)
RETURNS TABLE (
  id uuid, organization_id uuid, store_id uuid, type text, status text, slug text, region_code text,
  maintenance_message text, maintenance_expected_end_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
AS $$
  SELECT e.id, e.organization_id, e.store_id, e.type, e.status, e.slug, e.region_code,
         e.maintenance_message, e.maintenance_expected_end_at
  FROM public.environment e
  WHERE e.region_code = p_region_code
    AND e.status <> 'deleted'
    AND (e.slug = p_slug
         OR (e.previous_slug = p_slug AND e.previous_slug_expires_at > now()))
  ORDER BY (e.slug = p_slug) DESC
  LIMIT 1
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION scope_resolution.environment_by_id(uuid) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION scope_resolution.environment_by_host(text, text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION scope_resolution.environment_by_id(uuid) TO commerce_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION scope_resolution.environment_by_host(text, text) TO commerce_app;
