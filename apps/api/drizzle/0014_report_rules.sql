CREATE TABLE "deleted_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"period_start" date NOT NULL,
	"period_end" date NOT NULL,
	"deleted_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "deleted_drafts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "readiness_reports" ADD COLUMN "done_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deleted_drafts" ADD CONSTRAINT "deleted_drafts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deleted_drafts" ADD CONSTRAINT "deleted_drafts_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deleted_drafts_junior_id_index" ON "deleted_drafts" USING btree ("junior_id");--> statement-breakpoint
CREATE POLICY "managers_delete_own_drafts" ON "readiness_reports" AS PERMISSIVE FOR DELETE TO public USING (organization_id = app_organization_id() and app_role() is not null and app_manages(junior_id) and manager_id = app_user_id()
        and state = 'draft');--> statement-breakpoint
CREATE POLICY "junior_and_manager_read" ON "deleted_drafts" AS PERMISSIVE FOR SELECT TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (organization_id = app_organization_id() and app_role() is not null and app_manages(junior_id)));--> statement-breakpoint
ALTER POLICY "managers_add_drafts" ON "readiness_reports" TO public WITH CHECK (organization_id = app_organization_id() and app_role() is not null and app_manages(junior_id) and manager_id = app_user_id()
        and state = 'draft' and period_start <= period_end and content = '{}'::jsonb
        and comments = '[]'::jsonb and junior_comment is null
        and shared_at is null and done_at is null and finalized_at is null);
--> statement-breakpoint
-- Written by hand from here on.

-- Up to when an unanswered question holds a report back (D-030): ten whole working days after
-- the day it was asked, so until the end of the tenth. Monday to Friday, days in UTC, without
-- holidays. Ten of them are always two weeks, counted from the Friday before when it was
-- asked on a weekend.
CREATE FUNCTION app_question_holds_until(asked timestamptz) RETURNS timestamptz
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS
$$ SELECT (day - greatest(extract(isodow FROM day)::int - 5, 0) + 15)::timestamp AT TIME ZONE 'UTC'
  FROM (SELECT (asked AT TIME ZONE 'UTC')::date AS day) one $$;
--> statement-breakpoint
-- As in 0010, and changed by D-030:
-- - The junior says that they are done, or takes it back. The moment is set here.
-- - A report can become final once they are done or 7 days after sharing. A comment alone
--   doesn't count any more. Reports that are shared already follow this too: they have no
--   `done_at`, so they wait for one of the two. Final reports stay as they are.
-- - A question without an answer holds it back for ten working days at most, and not when it
--   was asked after the junior was done. Every one without an answer has to be in the final
--   report, marked as that: `content.questions` and `content.unanswered` hold the ids.
CREATE OR REPLACE FUNCTION app_readiness_report_steps() RETURNS trigger
LANGUAGE plpgsql SET search_path = public, pg_temp AS
$$ DECLARE
  is_request boolean := row_security_active('public.readiness_reports'::regclass);
  kept readiness_reports := old;
  is_held boolean;
  open_questions jsonb;
  said_open jsonb := coalesce(new.content -> 'unanswered', '[]'::jsonb);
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
    -- Saying it twice keeps the first moment.
    IF new.done_at IS NOT NULL THEN
      new.done_at := coalesce(old.done_at, now());
    END IF;
    kept.done_at := new.done_at;
  ELSIF old.state = 'draft' AND new.state = 'shared' THEN
    kept.shared_at := now();
    new.shared_at := now();
  ELSIF new.state = 'final' AND new.content <> '{}'::jsonb AND old.state IN ('shared', 'commented')
    AND (old.done_at IS NOT NULL OR old.shared_at <= now() - interval '7 days')
  THEN
    IF NOT app_lock_junior(old.junior_id) THEN
      RAISE EXCEPTION 'not a step a manager can take';
    END IF;
    SELECT coalesce(jsonb_agg(q.id), '[]'::jsonb),
        coalesce(bool_or(now() < app_question_holds_until(q.created_at)
          AND (old.done_at IS NULL OR q.created_at <= old.done_at)), false)
      INTO open_questions, is_held
      FROM number_questions q
      WHERE q.junior_id = old.junior_id AND q.answered_at IS NULL
        AND q.period_start <= old.period_end AND q.period_end >= old.period_start;
    IF is_held THEN
      RAISE EXCEPTION 'a question about these months has not been answered';
    END IF;
    IF NOT (said_open @> open_questions AND open_questions @> said_open
      AND coalesce(new.content -> 'questions', '[]'::jsonb) @> open_questions)
    THEN
      RAISE EXCEPTION 'a final report has to name its unanswered questions';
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
--> statement-breakpoint
-- What stays of a deleted draft. It runs as the owner of the tables, because nobody else may
-- add a row. The condition asks as whoever deletes: true for a request, false when a draft
-- goes with the junior's account, which must leave nothing.
CREATE FUNCTION app_keep_deleted_draft() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  INSERT INTO deleted_drafts (organization_id, junior_id, period_start, period_end, deleted_at)
    VALUES (old.organization_id, old.junior_id, old.period_start, old.period_end, now());
  RETURN NULL;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_keep_deleted_draft() FROM PUBLIC;
--> statement-breakpoint
CREATE TRIGGER keep_deleted_draft AFTER DELETE ON readiness_reports
FOR EACH ROW WHEN (row_security_active('public.readiness_reports'::regclass))
EXECUTE FUNCTION app_keep_deleted_draft();
--> statement-breakpoint
-- As for the view log in 0010: without the right, a policy added by mistake doesn't open it.
DO $$ DECLARE
  one record;
BEGIN
  FOR one IN
    SELECT DISTINCT g.grantee::regrole AS app
      FROM pg_class c, aclexplode(c.relacl) g
      WHERE c.oid = 'public.deleted_drafts'::regclass
        AND g.grantee <> 0 AND g.grantee <> c.relowner
  LOOP
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.deleted_drafts FROM %s', one.app);
  END LOOP;
END $$;
