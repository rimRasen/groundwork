CREATE TABLE "sheet_words" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"words" jsonb NOT NULL,
	"required" jsonb NOT NULL,
	"marks" jsonb,
	"changed_by" uuid,
	"changed_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sheet_words" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "sheet_words" ADD CONSTRAINT "sheet_words_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sheet_words" ADD CONSTRAINT "sheet_words_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "members_read" ON "sheet_words" AS PERMISSIVE FOR SELECT TO public USING (organization_id = app_organization_id() and app_role() is not null);--> statement-breakpoint
CREATE POLICY "admins_add" ON "sheet_words" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') and changed_by = app_user_id());--> statement-breakpoint
CREATE POLICY "admins_change" ON "sheet_words" AS PERMISSIVE FOR UPDATE TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin')) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') and changed_by = app_user_id());