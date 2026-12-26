-- What a junior was asked about a sheet, what they answered, and what nobody could place in it
-- (M17.5) is theirs. The three functions that hand work to a manager or an admin leave it out.
-- Otherwise they are as in 0007, 0009 and 0011. Content without a layout stays as it is.
CREATE FUNCTION app_without_answers(content jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE AS
$$ SELECT content #- '{layout,answers}' #- '{layout,unused}' $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_shared_examples(junior uuid)
RETURNS TABLE (id uuid, type work_type, title text, note text, content jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  IF NOT coalesce(app_manages(junior) OR (app_role() = 'junior' AND junior = app_user_id()), false) THEN
    RETURN;
  END IF;
  -- A submitted item can't be changed any more, so its last revision is the submitted one.
  RETURN QUERY SELECT e.id, w.type,
      coalesce(r.content ->> 'subject', r.content -> 'header' ->> 'title'), e.note,
      app_without_answers(r.content)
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
CREATE OR REPLACE FUNCTION app_disputed_work(dispute uuid)
RETURNS TABLE (content jsonb, places jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  IF app_role() IS DISTINCT FROM 'admin' THEN
    RETURN;
  END IF;
  RETURN QUERY SELECT app_without_answers(r.content),
      (SELECT jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'location', p.location,
          'span', p.span, 'quote', p.quote))
        FROM findings p
        WHERE p.check_id = f.check_id AND p.rule_version_id = f.rule_version_id)
    FROM disputes d
    JOIN findings f ON f.id = d.finding_id
    JOIN checks c ON c.id = f.check_id
    JOIN work_item_revisions r ON r.id = c.revision_id
    WHERE d.id = dispute AND d.organization_id = app_organization_id();
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_missed_work(report uuid) RETURNS TABLE (type work_type, content jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  IF app_role() IS DISTINCT FROM 'admin' THEN
    RETURN;
  END IF;
  RETURN QUERY SELECT w.type, app_without_answers(r.content)
    FROM missed_problems p
    JOIN checks c ON c.id = p.check_id
    JOIN work_item_revisions r ON r.id = c.revision_id
    JOIN work_items w ON w.id = r.work_item_id
    WHERE p.id = report AND p.organization_id = app_organization_id();
END $$;
