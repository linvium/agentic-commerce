-- Lower case without accents, for the columns people search: "petrovic" finds "Petrović".
-- Immutable, because the dictionary is named; generated columns need that.
CREATE FUNCTION search_fold(value text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT lower(public.unaccent('public.unaccent'::regdictionary, value))
$$;--> statement-breakpoint
-- A row level policy keeps `LIKE` from using an index, so these two never helped.
DROP INDEX "ix_customer_name_trgm";--> statement-breakpoint
DROP INDEX "ix_customer_email_trgm";--> statement-breakpoint
ALTER TABLE "customer" ADD COLUMN "search_text" text GENERATED ALWAYS AS (search_fold(email::text || ' ' || coalesce(first_name, '') || ' ' || coalesce(last_name, '') || ' ' || coalesce(company_name, '') || ' ' || coalesce(phone, '') || ' ' || coalesce(external_reference, ''))) STORED;--> statement-breakpoint
ALTER TABLE "sales_order" ADD COLUMN "search_text" text GENERATED ALWAYS AS (search_fold(coalesce(number, '') || ' ' || coalesce(draft_number, '') || ' ' || coalesce(customer_email::text, '') || ' ' || coalesce(customer_phone, '') || ' ' || coalesce(external_reference, '') || ' ' || coalesce(billing_address->>'first_name', '') || ' ' || coalesce(billing_address->>'last_name', '') || ' ' || coalesce(shipping_address->>'first_name', '') || ' ' || coalesce(shipping_address->>'last_name', '') || ' ' || coalesce(shipping_address->>'city', '') || ' ' || coalesce(shipping_address->>'postal_code', ''))) STORED;