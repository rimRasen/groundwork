CREATE TABLE "number_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"skill_id" uuid NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"answer" text,
	"answered_by" uuid,
	"answered_at" timestamp with time zone,
	CONSTRAINT "question_has_months" CHECK (period_start <= period_end),
	CONSTRAINT "question_has_text" CHECK (btrim(text) <> ''),
	CONSTRAINT "answer_is_whole" CHECK ((answer is null) = (answered_at is null) and (answer is null or btrim(answer) <> '')
        and (answered_by is null or answer is not null))
);
--> statement-breakpoint
ALTER TABLE "number_questions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "number_questions" ADD CONSTRAINT "number_questions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "number_questions" ADD CONSTRAINT "number_questions_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "number_questions" ADD CONSTRAINT "number_questions_skill_id_skills_id_fk" FOREIGN KEY ("skill_id") REFERENCES "public"."skills"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "number_questions" ADD CONSTRAINT "number_questions_answered_by_users_id_fk" FOREIGN KEY ("answered_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "number_questions_junior_id_index" ON "number_questions" USING btree ("junior_id");--> statement-breakpoint
CREATE UNIQUE INDEX "one_open_question" ON "number_questions" USING btree ("junior_id","skill_id","period_start","period_end") WHERE answered_at is null;--> statement-breakpoint
DROP POLICY "junior_and_viewer_read" ON "view_log" CASCADE;--> statement-breakpoint
CREATE POLICY "junior_and_manager_read" ON "number_questions" AS PERMISSIVE FOR SELECT TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (organization_id = app_organization_id() and app_role() is not null and app_manages(junior_id)));--> statement-breakpoint
CREATE POLICY "junior_asks" ON "number_questions" AS PERMISSIVE FOR INSERT TO public WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) and app_role() = 'junior' and created_at = now()
        and answer is null and answered_by is null and answered_at is null);--> statement-breakpoint
CREATE POLICY "managers_answer_once" ON "number_questions" AS PERMISSIVE FOR UPDATE TO public USING (organization_id = app_organization_id() and app_role() is not null and app_manages(junior_id) and answered_at is null) WITH CHECK (organization_id = app_organization_id() and app_role() is not null and app_manages(junior_id) and answer is not null
        and answered_by = app_user_id() and answered_at = now());--> statement-breakpoint
ALTER POLICY "viewer_adds" ON "view_log" TO public WITH CHECK (organization_id = app_organization_id() and app_role() is not null and viewer_id = app_user_id() and app_manages(junior_id)
        and viewed_at = now() and (viewed = 'report') = (report_id is not null)
        and (report_id is null or exists (select 1 from readiness_reports r
          where r.id = report_id and r.junior_id = view_log.junior_id)));--> statement-breakpoint
CREATE POLICY "junior_reads" ON "view_log" AS PERMISSIVE FOR SELECT TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) and (report_id is null
        or exists (select 1 from readiness_reports r where r.id = report_id)));
--> statement-breakpoint
-- Written by hand from here on.

-- What the app's role may do, whoever is signed in. Row-level security already has no policy
-- for the rest; without the right, a policy added by mistake doesn't open it. The role's name
-- is a setting, so this takes the rights from everybody but the owner of the tables.
DO $$ DECLARE
  one record;
BEGIN
  FOR one IN
    SELECT DISTINCT c.relname, g.grantee::regrole AS app
      FROM pg_class c, aclexplode(c.relacl) g
      WHERE c.oid IN ('public.view_log'::regclass, 'public.number_questions'::regclass)
        AND g.grantee <> 0 AND g.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON public.%I FROM %s', one.relname, one.app);
    IF one.relname = 'number_questions' THEN
      EXECUTE format('GRANT UPDATE (answer, answered_by, answered_at)
        ON public.number_questions TO %s', one.app);
    END IF;
  END LOOP;
END $$;
--> statement-breakpoint
-- A junior who asks about a report waits here for a manager who makes it final, and the
-- other way round: `app_lock_junior` (0008) locks the same row. Only ever the caller's own.
CREATE FUNCTION app_lock_me() RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  PERFORM 1 FROM members m
    WHERE m.user_id = app_user_id() AND m.organization_id = app_organization_id()
    FOR NO KEY UPDATE;
  RETURN FOUND;
END $$;
--> statement-breakpoint
-- As in 0008, and new: a report doesn't become final while a question about one of its
-- months has no answer. The lock comes first, so a question that is just being asked is seen.
CREATE OR REPLACE FUNCTION app_readiness_report_steps() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS
$$ DECLARE
  is_request boolean := row_security_active('public.readiness_reports'::regclass);
  kept readiness_reports := old;
BEGIN
  -- Final is final for everybody. The one exception is the name of a manager whose account
  -- is deleted: the foreign key empties it, as the owner of the tables.
  IF old.state = 'final' THEN
    kept.manager_id := new.manager_id;
    IF is_request OR new.manager_id IS NOT NULL OR new IS DISTINCT FROM kept THEN
      RAISE EXCEPTION 'a final report can not be changed';
    END IF;
    RETURN new;
  END IF;
  IF NOT is_request THEN
    RETURN new;
  END IF;

  -- `kept` becomes the row as this step may leave it; anything else in `new` is refused.
  kept.state := new.state;
  IF old.junior_id = app_user_id() THEN
    kept.comments := new.comments;
    IF old.state = 'draft' OR jsonb_typeof(new.comments) <> 'array'
      OR new.state <> (CASE WHEN new.comments = '[]'::jsonb THEN 'shared' ELSE 'commented' END)::report_state
    THEN
      RAISE EXCEPTION 'not a step a junior can take';
    END IF;
  ELSIF old.state = 'draft' AND new.state = 'shared' THEN
    kept.shared_at := now();
    new.shared_at := now();
  ELSIF new.state = 'final' AND new.content <> '{}'::jsonb AND (old.state = 'commented'
    OR (old.state = 'shared' AND old.shared_at <= now() - interval '7 days'))
  THEN
    IF NOT app_lock_junior(old.junior_id) THEN
      RAISE EXCEPTION 'not a step a manager can take';
    END IF;
    IF EXISTS (SELECT 1 FROM number_questions q
      WHERE q.junior_id = old.junior_id AND q.answered_at IS NULL
        AND q.period_start <= old.period_end AND q.period_end >= old.period_start)
    THEN
      RAISE EXCEPTION 'a question about these months has not been answered';
    END IF;
    kept.content := new.content;
    kept.finalized_at := now();
    new.finalized_at := now();
  ELSE
    RAISE EXCEPTION 'not a step a manager can take';
  END IF;
  IF new IS DISTINCT FROM kept THEN
    RAISE EXCEPTION 'this step can not change that';
  END IF;
  RETURN new;
END $$;
