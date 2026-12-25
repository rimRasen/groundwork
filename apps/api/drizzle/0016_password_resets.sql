CREATE TABLE "password_resets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"admin_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "password_resets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "password_resets" ADD CONSTRAINT "password_resets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_resets" ADD CONSTRAINT "password_resets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_resets" ADD CONSTRAINT "password_resets_admin_id_users_id_fk" FOREIGN KEY ("admin_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "password_resets_user_id_created_at_index" ON "password_resets" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE POLICY "person_reads" ON "password_resets" AS PERMISSIVE FOR SELECT TO public USING (organization_id = app_organization_id() and app_role() is not null and user_id = app_user_id());--> statement-breakpoint
CREATE POLICY "admins_add" ON "password_resets" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin') and admin_id = app_user_id() and app_same_organization(user_id)
        and created_at = now());
--> statement-breakpoint
-- Written by hand from here on.

-- As in 0010 for the view log: the app's role may only read and add, whoever is signed in, so
-- a policy added by mistake can't let an admin remove the trace of a reset.
DO $$ DECLARE
  one record;
BEGIN
  FOR one IN
    SELECT DISTINCT g.grantee::regrole AS app
      FROM pg_class c, aclexplode(c.relacl) g
      WHERE c.oid = 'public.password_resets'::regclass
        AND g.grantee <> 0 AND g.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON public.password_resets FROM %s', one.app);
  END LOOP;
END $$;
