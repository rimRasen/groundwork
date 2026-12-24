DROP POLICY "manager_writes" ON "readiness_reports" CASCADE;--> statement-breakpoint
ALTER TABLE "readiness_reports" ADD COLUMN "comments" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "readiness_reports" ADD COLUMN "shared_at" timestamp with time zone;--> statement-breakpoint
CREATE POLICY "managers_read" ON "readiness_reports" AS PERMISSIVE FOR SELECT TO public USING (organization_id = app_organization_id() and app_role() is not null and app_manages(junior_id));--> statement-breakpoint
CREATE POLICY "managers_add_drafts" ON "readiness_reports" AS PERMISSIVE FOR INSERT TO public WITH CHECK (organization_id = app_organization_id() and app_role() is not null and app_manages(junior_id) and manager_id = app_user_id()
        and state = 'draft' and period_start <= period_end and content = '{}'::jsonb
        and comments = '[]'::jsonb and junior_comment is null
        and shared_at is null and finalized_at is null);--> statement-breakpoint
CREATE POLICY "managers_share_and_finalize" ON "readiness_reports" AS PERMISSIVE FOR UPDATE TO public USING (organization_id = app_organization_id() and app_role() is not null and app_manages(junior_id) and state <> 'final') WITH CHECK (organization_id = app_organization_id() and app_role() is not null and app_manages(junior_id));--> statement-breakpoint
CREATE POLICY "junior_comments" ON "readiness_reports" AS PERMISSIVE FOR UPDATE TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) and state in ('shared', 'commented')) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) and state in ('shared', 'commented'));--> statement-breakpoint
CREATE POLICY "jobs_read_final" ON "readiness_reports" AS PERMISSIVE FOR SELECT TO public USING ((app_is_system() and organization_id = app_organization_id()) and state = 'final');--> statement-breakpoint
-- Written by hand from here on.

-- Whoever makes a report final waits here for whoever is writing the junior's month-end
-- numbers, and the other way round: `lockMember` (evidence/snapshots.ts) locks the same row.
-- A manager can't lock a row of `members` themselves. False when the junior isn't theirs.
CREATE FUNCTION app_lock_junior(junior uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  IF NOT coalesce(app_manages(junior), false) THEN
    RETURN false;
  END IF;
  PERFORM 1 FROM members m
    WHERE m.user_id = junior AND m.organization_id = app_organization_id()
    FOR NO KEY UPDATE;
  RETURN FOUND;
END $$;
--> statement-breakpoint
-- The steps of a report: draft → shared ⇄ commented → final. Row-level security says who may
-- change a row, but can't compare it with what it was; this does. It runs as the caller, so
-- that `row_security_active` tells a request or a job from the owner of the tables, who
-- only has the first rule. The two moments are set here, so nobody can backdate one.
CREATE FUNCTION app_readiness_report_steps() RETURNS trigger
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
CREATE TRIGGER readiness_report_steps BEFORE UPDATE ON readiness_reports
FOR EACH ROW EXECUTE FUNCTION app_readiness_report_steps();
