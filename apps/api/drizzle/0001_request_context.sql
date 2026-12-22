-- Who is asking (M2.5). The API sets these for each request, inside its transaction:
--   app.user_id, app.organization_id: the signed-in user and their organization
--   app.actor = 'system': a background job, which acts for one organization at a time
-- Row-level security policies call these functions. The role is always looked up, never
-- taken from the request, so a wrong setting can't turn a junior into an admin.
-- `security definer` lets a function read a table the caller can't; each answers only one
-- yes-or-no question and has a fixed search path. Bodies are checked when first run, so
-- they may name tables that the next migration creates.

CREATE FUNCTION app_user_id() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE FUNCTION app_organization_id() RETURNS uuid LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('app.organization_id', true), '')::uuid $$;
--> statement-breakpoint
CREATE FUNCTION app_is_system() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT coalesce(current_setting('app.actor', true), '') = 'system' $$;
--> statement-breakpoint
-- The user's role in the current organization, or null when they aren't a member of it.
CREATE FUNCTION app_role() RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp AS
$$ BEGIN
  RETURN (SELECT m.role::text FROM members m
    WHERE m.user_id = app_user_id() AND m.organization_id = app_organization_id());
END $$;
--> statement-breakpoint
-- The user is a manager of this junior in the current organization.
CREATE FUNCTION app_manages(junior uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp AS
$$ BEGIN
  RETURN app_role() = 'manager' AND EXISTS (SELECT 1 FROM manager_assignments a
    WHERE a.manager_id = app_user_id() AND a.junior_id = junior
      AND a.organization_id = app_organization_id());
END $$;
--> statement-breakpoint
-- The person is a member of the current organization, and so is the user (or a job asks).
CREATE FUNCTION app_same_organization(person uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp AS
$$ BEGIN
  RETURN (app_role() IS NOT NULL OR app_is_system()) AND EXISTS (SELECT 1 FROM members m
    WHERE m.user_id = person AND m.organization_id = app_organization_id());
END $$;
--> statement-breakpoint
CREATE FUNCTION app_finding_disputed(finding uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp AS
$$ BEGIN
  RETURN EXISTS (SELECT 1 FROM disputes d WHERE d.finding_id = finding);
END $$;
--> statement-breakpoint
CREATE FUNCTION app_revision_disputed(revision uuid) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = public, pg_temp AS
$$ BEGIN
  RETURN EXISTS (SELECT 1 FROM disputes d
    JOIN findings f ON f.id = d.finding_id
    JOIN checks c ON c.id = f.check_id
    WHERE c.revision_id = revision);
END $$;
