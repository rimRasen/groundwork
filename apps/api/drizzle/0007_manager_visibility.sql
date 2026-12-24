CREATE TABLE "shared_examples" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"junior_id" uuid NOT NULL,
	"work_item_id" uuid NOT NULL,
	"note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "shared_examples_workItemId_unique" UNIQUE("work_item_id")
);
--> statement-breakpoint
ALTER TABLE "shared_examples" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "shared_examples" ADD CONSTRAINT "shared_examples_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shared_examples" ADD CONSTRAINT "shared_examples_junior_id_users_id_fk" FOREIGN KEY ("junior_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shared_examples" ADD CONSTRAINT "shared_examples_work_item_id_work_items_id_fk" FOREIGN KEY ("work_item_id") REFERENCES "public"."work_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "shared_examples_junior_id_index" ON "shared_examples" USING btree ("junior_id");--> statement-breakpoint
CREATE POLICY "owner_only" ON "shared_examples" AS PERMISSIVE FOR ALL TO public USING ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id())) WITH CHECK ((organization_id = app_organization_id() and app_role() is not null and junior_id = app_user_id()) or (app_is_system() and organization_id = app_organization_id()));--> statement-breakpoint
-- Written by hand from here on. What managers get from tables they can't read. Like the
-- functions in 0001, these run as the table owner and look the caller up themselves.

-- The work a junior shared, for that junior and their managers of today: the submitted
-- version and the note. No dates and no ids of the work, so nothing around it can be told.
CREATE FUNCTION app_shared_examples(junior uuid)
RETURNS TABLE (id uuid, type work_type, title text, note text, content jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  IF NOT coalesce(app_manages(junior) OR (app_role() = 'junior' AND junior = app_user_id()), false) THEN
    RETURN;
  END IF;
  -- A submitted item can't be changed any more, so its last revision is the submitted one.
  RETURN QUERY SELECT e.id, w.type,
      coalesce(r.content ->> 'subject', r.content -> 'header' ->> 'title'), e.note, r.content
    FROM shared_examples e
    JOIN work_items w ON w.id = e.work_item_id AND w.junior_id = e.junior_id
    JOIN work_item_revisions r ON r.work_item_id = w.id
    WHERE e.junior_id = junior AND e.organization_id = app_organization_id()
      AND w.organization_id = e.organization_id
      AND w.submitted_at IS NOT NULL AND r.content IS NOT NULL
      AND r.number = (SELECT max(n.number) FROM work_item_revisions n WHERE n.work_item_id = w.id)
    ORDER BY e.created_at DESC, e.id;
END $$;
--> statement-breakpoint
-- The rules that were hard for everyone in the 90 days up to the end of a finished month
-- (docs/design/skill-model.md), and how many juniors had enough checks to say so. Any member
-- may ask. A rule with fewer than 5 such juniors isn't in the answer at all, whatever the
-- result, and only whole months can be asked for: both keep a person from being recognised.
CREATE FUNCTION app_hard_for_everyone(month date)
RETURNS TABLE (rule uuid, juniors integer)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ DECLARE
  month_end timestamp := date_trunc('month', month::timestamp) + interval '1 month';
BEGIN
  IF app_role() IS NULL OR month_end IS NULL OR month_end > now() AT TIME ZONE 'UTC' THEN
    RETURN;
  END IF;
  RETURN QUERY SELECT one.rule_id, count(*)::integer
    FROM (
      SELECT e.rule_id, count(*) AS opportunities,
        count(*) FILTER (WHERE e.result = 'error') AS problems
      FROM evidence_events e
      WHERE e.organization_id = app_organization_id()
        AND e.kind = 'first_draft' AND e.status IN ('counted', 'corrected')
        AND e.occurred_at >= (month_end - interval '90 days') AT TIME ZONE 'UTC'
        AND e.occurred_at < month_end AT TIME ZONE 'UTC'
      GROUP BY e.rule_id, e.junior_id
      HAVING count(*) >= 3
    ) one
    GROUP BY one.rule_id
    HAVING count(*) >= 5
      AND count(*) FILTER (WHERE one.problems * 2 > one.opportunities) * 2 >= count(*);
END $$;
