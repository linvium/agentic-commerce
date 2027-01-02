ALTER TABLE "gdpr_request" DROP CONSTRAINT "gdpr_request_status_valid";--> statement-breakpoint
ALTER TABLE "customer_account_settings" ADD COLUMN "data_request_path" text DEFAULT '/data-request/confirm' NOT NULL;--> statement-breakpoint
ALTER TABLE "gdpr_request" ADD COLUMN "verification_token_hash" "bytea";--> statement-breakpoint
ALTER TABLE "gdpr_request" ADD COLUMN "verification_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "gdpr_request" ADD COLUMN "locale" text;--> statement-breakpoint
ALTER TABLE "gdpr_request" ADD COLUMN "channel_id" uuid;--> statement-breakpoint
ALTER TABLE "gdpr_request" ADD CONSTRAINT "gdpr_request_channel_id_channel_id_fk" FOREIGN KEY ("channel_id") REFERENCES "public"."channel"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_gdpr_unverified_email" ON "gdpr_request" USING btree ("environment_id","type","subject_email") WHERE "gdpr_request"."status" = 'pending_verification';--> statement-breakpoint
CREATE INDEX "ix_gdpr_verification" ON "gdpr_request" USING btree ("verification_token_hash") WHERE "gdpr_request"."verification_token_hash" IS NOT NULL;--> statement-breakpoint
ALTER TABLE "gdpr_request" ADD CONSTRAINT "gdpr_request_verification" CHECK (("gdpr_request"."status" = 'pending_verification') = ("gdpr_request"."verification_token_hash" IS NOT NULL)
        AND ("gdpr_request"."verification_token_hash" IS NULL) = ("gdpr_request"."verification_expires_at" IS NULL));--> statement-breakpoint
ALTER TABLE "gdpr_request" ADD CONSTRAINT "gdpr_request_status_valid" CHECK ("gdpr_request"."status" IN ('pending_verification','pending','scheduled','processing','completed','failed','cancelled','rejected'));