-- Problems the checker missed (M8.4). The functions are written by hand, the tables generated.
-- Like those in 0001, 0007 and 0009 they run as the table owner and look the caller up
-- themselves. This one comes first, because a policy below uses it.

-- Who may report something about a check: the junior whose work it is, and their manager of
-- today if the junior shares that work, about the submitted version only. The check must be
-- done: until then it may still find the problem.
CREATE FUNCTION app_may_report_missed(about uuid, junior uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  RETURN EXISTS (SELECT 1 FROM checks c
    JOIN work_item_revisions r ON r.id = c.revision_id
    JOIN work_items w ON w.id = r.work_item_id
    WHERE c.id = about AND c.junior_id = junior AND c.organization_id = app_organization_id()
      AND c.status = 'done' AND r.content IS NOT NULL
      AND ((app_role() = 'junior' AND junior = app_user_id())
        OR (app_manages(junior) AND w.submitted_at IS NOT NULL
          AND EXISTS (SELECT 1 FROM shared_examples e WHERE e.work_item_id = w.id)
          AND r.number = (SELECT max(n.number) FROM work_item_revisions n
            WHERE n.work_item_id = w.id))));
END $$;
--> statement-breakpoint
CREATE TYPE "public"."missed_status" AS ENUM('open', 'rejected', 'example_added', 'found_now', 'rule_needed');--> statement-breakpoint
CREATE TABLE "checker_examples" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"rule_version_id" uuid NOT NULL,
	"work" jsonb NOT NULL,
	"expected" jsonb NOT NULL,
	"rule_applied" boolean NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "checker_examples" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "missed_problems" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"reported_by" uuid,
	"check_id" uuid NOT NULL,
	"rule_id" uuid,
	"location" text,
	"span" jsonb,
	"note" text,
	"status" "missed_status" DEFAULT 'open' NOT NULL,
	"decided_rule_id" uuid,
	"rule_version_id" uuid,
	"needed_rule" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "missed_decided" CHECK ((status = 'open') = (decided_at is null)),
	CONSTRAINT "missed_has_rule" CHECK ((status in ('example_added', 'found_now')) = (decided_rule_id is not null)),
	CONSTRAINT "missed_needs_rule" CHECK ((status = 'rule_needed') = (needed_rule is not null))
);
--> statement-breakpoint
ALTER TABLE "missed_problems" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "checker_examples" ADD CONSTRAINT "checker_examples_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checker_examples" ADD CONSTRAINT "checker_examples_rule_version_id_rule_versions_id_fk" FOREIGN KEY ("rule_version_id") REFERENCES "public"."rule_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checker_examples" ADD CONSTRAINT "checker_examples_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missed_problems" ADD CONSTRAINT "missed_problems_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missed_problems" ADD CONSTRAINT "missed_problems_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missed_problems" ADD CONSTRAINT "missed_problems_reported_by_users_id_fk" FOREIGN KEY ("reported_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missed_problems" ADD CONSTRAINT "missed_problems_check_id_checks_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."checks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missed_problems" ADD CONSTRAINT "missed_problems_rule_id_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."rules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missed_problems" ADD CONSTRAINT "missed_problems_decided_rule_id_rules_id_fk" FOREIGN KEY ("decided_rule_id") REFERENCES "public"."rules"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missed_problems" ADD CONSTRAINT "missed_problems_rule_version_id_rule_versions_id_fk" FOREIGN KEY ("rule_version_id") REFERENCES "public"."rule_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "missed_problems" ADD CONSTRAINT "missed_problems_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "checker_examples_rule_version_id_index" ON "checker_examples" USING btree ("rule_version_id");--> statement-breakpoint
CREATE INDEX "missed_problems_check_id_index" ON "missed_problems" USING btree ("check_id");--> statement-breakpoint
CREATE INDEX "missed_problems_organization_id_status_created_at_index" ON "missed_problems" USING btree ("organization_id","status","created_at");--> statement-breakpoint
CREATE POLICY "admins_read" ON "checker_examples" AS PERMISSIVE FOR SELECT TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin'));--> statement-breakpoint
CREATE POLICY "system_adds" ON "checker_examples" AS PERMISSIVE FOR ALL TO public USING ((app_is_system() and organization_id = app_organization_id())) WITH CHECK ((app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
CREATE POLICY "junior_reads" ON "missed_problems" AS PERMISSIVE FOR SELECT TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()));--> statement-breakpoint
CREATE POLICY "admins_read" ON "missed_problems" AS PERMISSIVE FOR SELECT TO public USING ((organization_id = app_organization_id() and app_role() is not null and app_role() = 'admin'));--> statement-breakpoint
CREATE POLICY "readers_report" ON "missed_problems" AS PERMISSIVE FOR INSERT TO public WITH CHECK (organization_id = app_organization_id() and app_role() is not null and reported_by = app_user_id() and status = 'open'
        and rule_version_id is null and decided_by is null
        and app_may_report_missed(check_id, junior_id));--> statement-breakpoint
CREATE POLICY "system_decides" ON "missed_problems" AS PERMISSIVE FOR ALL TO public USING ((app_is_system() and organization_id = app_organization_id())) WITH CHECK ((app_is_system() and organization_id = app_organization_id()));
--> statement-breakpoint
-- The check a manager's report about a shared example is about: the newest finished one of the
-- submitted version. For the API only, which never answers these ids. No row for an example
-- that this manager can't read; no check while the last one isn't done.
CREATE FUNCTION app_shared_check(example uuid) RETURNS TABLE (check_id uuid, junior_id uuid)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  RETURN QUERY SELECT
      (SELECT c.id FROM checks c JOIN work_item_revisions r ON r.id = c.revision_id
        WHERE r.work_item_id = w.id AND c.status = 'done'
          AND r.number = (SELECT max(n.number) FROM work_item_revisions n
            WHERE n.work_item_id = w.id)
        ORDER BY c.created_at DESC LIMIT 1),
      e.junior_id
    FROM shared_examples e
    JOIN work_items w ON w.id = e.work_item_id
    WHERE e.id = example AND e.organization_id = app_organization_id()
      AND app_manages(e.junior_id);
END $$;
--> statement-breakpoint
-- What a report is about, for an admin of the firm: the one revision, and not whose it is.
-- The content is null once the text of the work has been deleted.
CREATE FUNCTION app_missed_work(report uuid) RETURNS TABLE (type work_type, content jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  IF app_role() IS DISTINCT FROM 'admin' THEN
    RETURN;
  END IF;
  RETURN QUERY SELECT w.type, r.content
    FROM missed_problems p
    JOIN checks c ON c.id = p.check_id
    JOIN work_item_revisions r ON r.id = c.revision_id
    JOIN work_items w ON w.id = r.work_item_id
    WHERE p.id = report AND p.organization_id = app_organization_id();
END $$;
--> statement-breakpoint
-- As in 0009, with one more count: pieces of work in which the rule missed something, as an
-- admin accepted. It is held back below 5 juniors like the findings, because it is about the
-- same work. A new column needs a new function.
DROP FUNCTION app_rule_health();
--> statement-breakpoint
CREATE FUNCTION app_rule_health()
RETURNS TABLE (rule uuid, opportunities integer, findings integer, disputes integer,
  waiting integer, upheld integer, missed integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ DECLARE
  wording text[] := '{title,severity,source,questions}';
BEGIN
  IF app_role() IS DISTINCT FROM 'admin' THEN
    RETURN;
  END IF;
  RETURN QUERY
  WITH newest AS (
    SELECT DISTINCT ON (v.rule_id) v.rule_id, v.content - wording AS checks_for
      FROM rule_versions v
      WHERE v.organization_id = app_organization_id()
      ORDER BY v.rule_id, v.version DESC
  ), same AS (
    SELECT v.id, v.rule_id FROM rule_versions v
      JOIN newest n ON n.rule_id = v.rule_id AND v.content - wording = n.checks_for
  ), applied AS (
    SELECT s.rule_id, count(DISTINCT r.work_item_id)::integer AS work,
        count(DISTINCT o.junior_id) AS juniors
      FROM opportunities o
      JOIN same s ON s.id = o.rule_version_id
      JOIN checks c ON c.id = o.check_id
      JOIN work_item_revisions r ON r.id = c.revision_id
      GROUP BY s.rule_id
  ), found AS (
    SELECT s.rule_id, count(DISTINCT r.work_item_id)::integer AS work
      FROM findings f
      JOIN same s ON s.id = f.rule_version_id
      JOIN checks c ON c.id = f.check_id
      JOIN work_item_revisions r ON r.id = c.revision_id
      GROUP BY s.rule_id
  ), disputed AS (
    SELECT s.rule_id, count(*)::integer AS work,
        (count(*) FILTER (WHERE d.status = 'open' AND r.content IS NOT NULL))::integer AS waiting,
        (count(*) FILTER (WHERE d.status = 'upheld'))::integer AS upheld
      FROM disputes d
      JOIN findings f ON f.id = d.finding_id
      JOIN same s ON s.id = f.rule_version_id
      JOIN checks c ON c.id = f.check_id
      JOIN work_item_revisions r ON r.id = c.revision_id
      GROUP BY s.rule_id
  ), missing AS (
    SELECT s.rule_id, count(DISTINCT r.work_item_id)::integer AS work
      FROM missed_problems p
      JOIN same s ON s.id = p.rule_version_id
      JOIN checks c ON c.id = p.check_id
      JOIN work_item_revisions r ON r.id = c.revision_id
      WHERE p.status IN ('example_added', 'found_now')
      GROUP BY s.rule_id
  )
  SELECT n.rule_id,
      CASE WHEN a.juniors >= 5 THEN a.work END,
      CASE WHEN a.juniors >= 5 THEN coalesce(f.work, 0) END,
      coalesce(d.work, 0), coalesce(d.waiting, 0), coalesce(d.upheld, 0),
      CASE WHEN a.juniors >= 5 THEN coalesce(m.work, 0) END
    FROM newest n
    LEFT JOIN applied a ON a.rule_id = n.rule_id
    LEFT JOIN found f ON f.rule_id = n.rule_id
    LEFT JOIN disputed d ON d.rule_id = n.rule_id
    LEFT JOIN missing m ON m.rule_id = n.rule_id;
END $$;
