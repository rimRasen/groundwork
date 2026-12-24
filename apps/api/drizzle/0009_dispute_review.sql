-- What an admin needs to review disputes and rules (M8.3). Written by hand: functions only.
-- Like those in 0001 and 0007 they run as the table owner and look the caller up themselves.

-- The two functions behind the policies `admins_read_disputed` answered anybody, about any
-- firm: whoever had an id could ask whether a junior had disputed it. The policies only ask
-- for an admin, so for them nothing changes.
CREATE OR REPLACE FUNCTION app_finding_disputed(finding uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  RETURN coalesce(app_role() = 'admin', false) AND EXISTS (SELECT 1 FROM disputes d
    WHERE d.finding_id = finding AND d.organization_id = app_organization_id());
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_revision_disputed(revision uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  RETURN coalesce(app_role() = 'admin', false) AND EXISTS (SELECT 1 FROM disputes d
    JOIN findings f ON f.id = d.finding_id
    JOIN checks c ON c.id = f.check_id
    WHERE c.revision_id = revision AND d.organization_id = app_organization_id());
END $$;
--> statement-breakpoint
-- What a dispute is about, for an admin of the firm: the one revision, and every place where
-- that check found the disputed rule, because a decision is about all of them. Nothing says
-- whose work it is. The content is null once the text of the work has been deleted.
CREATE FUNCTION app_disputed_work(dispute uuid)
RETURNS TABLE (content jsonb, places jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS
$$ BEGIN
  IF app_role() IS DISTINCT FROM 'admin' THEN
    RETURN;
  END IF;
  RETURN QUERY SELECT r.content,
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
-- How each rule does, for an admin of the firm. Everything is counted once per piece of work,
-- however often it was checked, because a junior can dispute a rule once per piece of work.
-- A version counts if it checks the same as the newest one: an edit of the title, severity,
-- source or prepared questions keeps the history, any other starts again (like `scored`,
-- D-019; `whatIsChecked` in playbook.ts has the same list).
--
-- How often a rule applied and found something is a person's error rate if only one person
-- did that kind of work. So both are null unless at least 5 juniors had it checked, the
-- number `app_hard_for_everyone` uses. An admin sees every dispute anyway.
CREATE FUNCTION app_rule_health()
RETURNS TABLE (rule uuid, opportunities integer, findings integer, disputes integer,
  waiting integer, upheld integer)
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
  )
  SELECT n.rule_id,
      CASE WHEN a.juniors >= 5 THEN a.work END,
      CASE WHEN a.juniors >= 5 THEN coalesce(f.work, 0) END,
      coalesce(d.work, 0), coalesce(d.waiting, 0), coalesce(d.upheld, 0)
    FROM newest n
    LEFT JOIN applied a ON a.rule_id = n.rule_id
    LEFT JOIN found f ON f.rule_id = n.rule_id
    LEFT JOIN disputed d ON d.rule_id = n.rule_id;
END $$;
