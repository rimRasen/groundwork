CREATE TABLE "less_help" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"work_item_id" uuid NOT NULL,
	"skill_id" uuid NOT NULL,
	"step" smallint NOT NULL,
	"opportunities" integer NOT NULL,
	"problems" integer NOT NULL,
	"rule_ids" uuid[] NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "less_help_workItemId_skillId_unique" UNIQUE("work_item_id","skill_id"),
	CONSTRAINT "less_help_step_2_or_3" CHECK (step in (2, 3))
);
--> statement-breakpoint
ALTER TABLE "less_help" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "less_help" ADD CONSTRAINT "less_help_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "less_help" ADD CONSTRAINT "less_help_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "less_help" ADD CONSTRAINT "less_help_work_item_id_work_items_id_fk" FOREIGN KEY ("work_item_id") REFERENCES "public"."work_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "less_help" ADD CONSTRAINT "less_help_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "owner_only" ON "less_help" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id()));