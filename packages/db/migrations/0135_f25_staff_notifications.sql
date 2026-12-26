CREATE TABLE "staff_alert_signal" (
	"environment_id" uuid DEFAULT current_setting('app.environment_id')::uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"subject_id" text,
	"channel_id" uuid,
	"actor_type" text NOT NULL,
	"actor_id" uuid,
	"data" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_alert_signal_environment_id_event_id_pk" PRIMARY KEY("environment_id","event_id"),
	CONSTRAINT "staff_alert_signal_status" CHECK ("staff_alert_signal"."status" in ('pending', 'done', 'failed'))
);
--> statement-breakpoint
ALTER TABLE "staff_alert_signal" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "staff_notification" (
	"id" uuid PRIMARY KEY NOT NULL,
	"environment_id" uuid DEFAULT current_setting('app.environment_id')::uuid NOT NULL,
	"recipient_user_id" uuid NOT NULL,
	"alert_type" text NOT NULL,
	"severity" text NOT NULL,
	"title" text NOT NULL,
	"body" text,
	"params" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"link" jsonb,
	"source_event_id" uuid,
	"group_key" text,
	"occurrence_count" integer DEFAULT 1 NOT NULL,
	"last_occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"in_app" boolean DEFAULT true NOT NULL,
	"read_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"email_status" text DEFAULT 'not_requested' NOT NULL,
	"email_delivery" text DEFAULT 'immediate' NOT NULL,
	"email_attempts" integer DEFAULT 0 NOT NULL,
	"email_next_at" timestamp with time zone,
	"emailed_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_notification_severity" CHECK ("staff_notification"."severity" in ('info', 'warning', 'critical')),
	CONSTRAINT "staff_notification_email_status" CHECK ("staff_notification"."email_status" in ('not_requested', 'pending', 'sent', 'digest_pending', 'digested', 'failed', 'suppressed')),
	CONSTRAINT "staff_notification_occurrences" CHECK ("staff_notification"."occurrence_count" >= 1)
);
--> statement-breakpoint
ALTER TABLE "staff_notification" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "staff_alert_signal" ADD CONSTRAINT "staff_alert_signal_environment_id_environment_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."environment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_notification" ADD CONSTRAINT "staff_notification_environment_id_environment_id_fk" FOREIGN KEY ("environment_id") REFERENCES "public"."environment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_notification" ADD CONSTRAINT "staff_notification_recipient_user_id_user_account_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."user_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ix_staff_alert_signal_pending" ON "staff_alert_signal" USING btree ("created_at") WHERE "staff_alert_signal"."status" = 'pending';--> statement-breakpoint
CREATE UNIQUE INDEX "uq_snt_event" ON "staff_notification" USING btree ("environment_id","recipient_user_id","source_event_id","alert_type") WHERE "staff_notification"."source_event_id" is not null;--> statement-breakpoint
CREATE INDEX "ix_snt_inbox" ON "staff_notification" USING btree ("environment_id","recipient_user_id","last_occurred_at" desc,"id" desc);--> statement-breakpoint
CREATE INDEX "ix_snt_unread" ON "staff_notification" USING btree ("environment_id","recipient_user_id","group_key") WHERE "staff_notification"."read_at" is null and "staff_notification"."archived_at" is null;--> statement-breakpoint
CREATE INDEX "ix_snt_email" ON "staff_notification" USING btree ("environment_id","email_status") WHERE "staff_notification"."email_status" in ('pending', 'digest_pending');--> statement-breakpoint
CREATE INDEX "ix_snt_expiry" ON "staff_notification" USING btree ("expires_at");--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "staff_alert_signal" AS PERMISSIVE FOR ALL TO public USING (environment_id = (SELECT nullif(current_setting('app.environment_id', true), '')::uuid)) WITH CHECK (environment_id = (SELECT nullif(current_setting('app.environment_id', true), '')::uuid));--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "staff_notification" AS PERMISSIVE FOR ALL TO public USING (environment_id = (SELECT nullif(current_setting('app.environment_id', true), '')::uuid)) WITH CHECK (environment_id = (SELECT nullif(current_setting('app.environment_id', true), '')::uuid));