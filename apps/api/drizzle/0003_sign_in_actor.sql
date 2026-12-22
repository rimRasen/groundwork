-- The sign-in library's own connection sets app.actor = 'auth' (M3.1). Nothing else does.
CREATE FUNCTION app_is_auth() RETURNS boolean LANGUAGE sql STABLE AS
$$ SELECT coalesce(current_setting('app.actor', true), '') = 'auth' $$;
