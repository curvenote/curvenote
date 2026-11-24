-- scms-auth:add-scopes target=holders-of holds=samples:read add=ext:samples:read
-- scms-auth:add-scopes target=holders-of holds=samples:ingest add=ext:samples:ingest
-- scms-auth:add-scopes target=holders-of holds=samples:curate add=ext:samples:curate
-- scms-auth:add-scopes target=holders-of holds=demo:compliance:read add=ext:compliance:read
-- scms-auth:add-scopes target=holders-of holds=demo:compliance:admin add=ext:compliance:admin
--
-- Extension scopes start with ext:. The samples scopes
-- (samples:read, samples:ingest, samples:curate) become ext:samples:read, ext:samples:ingest and
-- ext:samples:curate; the compliance scopes (demo:compliance:read, demo:compliance:admin) become
-- ext:compliance:read and ext:compliance:admin. SCOPE_ALIASES in @curvenote/scms-core makes the
-- two names of each the same scope in every check, so this migration changes no answer: it writes
-- the new name next to the old one on every SystemRoleScope and Role row holding the old name, so
-- the rows read the same without the aliases. The old names stay on the
-- rows while the aliases exist. No code default holds either name. Access rows (the compliance
-- extension's sharing grants) are the extension's to read under both names.
--
-- Additive only: one ROLE_UPDATED Activity row per changed row, listing every name it got,
-- authored by the submissions service account. Down:
-- prisma/scripts/down/20261114180000_extension_scope_names.sql (run by hand).
--
-- Only a row whose scopes are a jsonb array of strings is changed: the helpers read any
-- other value as no scopes (a system role) or ignore the role (a custom role), so merging into it
-- would make it grant. Such a row holding an old name without its ext: name is left exactly as it
-- is, and one ROLE_UPDATED row records the skip (data.skipped, data.reason; no data.added).

SET lock_timeout = '5s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "User" WHERE id = '018b9034-d660-7a20-9135-5794c1eb0bfb') THEN
    RAISE EXCEPTION 'scms-auth: the submissions service account row is missing; it authors the audit rows';
  END IF;
END $$;

-- System role rows holding an old name without its ext: name whose scopes are not an array of
-- strings: left as they are, and logged
WITH steps(holds, adds) AS (VALUES
  ('["samples:read"]'::jsonb, '["ext:samples:read"]'::jsonb),
  ('["samples:ingest"]'::jsonb, '["ext:samples:ingest"]'::jsonb),
  ('["samples:curate"]'::jsonb, '["ext:samples:curate"]'::jsonb),
  ('["demo:compliance:read"]'::jsonb, '["ext:compliance:read"]'::jsonb),
  ('["demo:compliance:admin"]'::jsonb, '["ext:compliance:admin"]'::jsonb)
)
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED',
       jsonb_build_object(
         'role', r.role, 'system_role', true, 'skipped', true,
         'migration', '20261114180000_extension_scope_names',
         'reason', 'scopes is not a jsonb array of strings')
FROM "SystemRoleScope" r
  WHERE EXISTS (SELECT 1 FROM steps s WHERE r.scopes @> s.holds AND NOT (r.scopes @> s.adds))
    AND NOT CASE WHEN jsonb_typeof(r.scopes) = 'array'
                 THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                                  WHERE jsonb_typeof(e) <> 'string')
                 ELSE false END;

-- System role rows: a row holding an old name and not its ext: name gets the ext: name; one audit
-- row per changed row lists every name it got
WITH steps(holds, adds) AS (VALUES
  ('["samples:read"]'::jsonb, '["ext:samples:read"]'::jsonb),
  ('["samples:ingest"]'::jsonb, '["ext:samples:ingest"]'::jsonb),
  ('["samples:curate"]'::jsonb, '["ext:samples:curate"]'::jsonb),
  ('["demo:compliance:read"]'::jsonb, '["ext:compliance:read"]'::jsonb),
  ('["demo:compliance:admin"]'::jsonb, '["ext:compliance:admin"]'::jsonb)
),
wanted AS (
  SELECT r.role AS role, jsonb_agg(DISTINCT s.adds->>0 ORDER BY s.adds->>0) AS added
  FROM "SystemRoleScope" r
  JOIN steps s ON r.scopes @> s.holds AND NOT (r.scopes @> s.adds)
  WHERE CASE WHEN jsonb_typeof(r.scopes) = 'array'
             THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                              WHERE jsonb_typeof(e) <> 'string')
             ELSE false END
  GROUP BY r.role
),
changed AS (
  UPDATE "SystemRoleScope" r
  SET scopes = (SELECT jsonb_agg(x ORDER BY x)
                FROM (SELECT DISTINCT jsonb_array_elements_text(r.scopes || w.added) AS x) t),
      date_modified = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  FROM wanted w
  WHERE r.role = w.role
    AND CASE WHEN jsonb_typeof(r.scopes) = 'array'
             THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                              WHERE jsonb_typeof(e) <> 'string')
             ELSE false END
  RETURNING r.role AS role, w.added AS added
)
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED',
       jsonb_build_object(
         'role', c.role, 'system_role', true, 'inserted', false,
         'migration', '20261114180000_extension_scope_names',
         'added', c.added)
FROM changed c;

-- Custom role rows holding an old name without its ext: name whose scopes are not an array of
-- strings: left as they are, and logged
WITH steps(holds, adds) AS (VALUES
  ('["samples:read"]'::jsonb, '["ext:samples:read"]'::jsonb),
  ('["samples:ingest"]'::jsonb, '["ext:samples:ingest"]'::jsonb),
  ('["samples:curate"]'::jsonb, '["ext:samples:curate"]'::jsonb),
  ('["demo:compliance:read"]'::jsonb, '["ext:compliance:read"]'::jsonb),
  ('["demo:compliance:admin"]'::jsonb, '["ext:compliance:admin"]'::jsonb)
)
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, role_id, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED', r.id,
       jsonb_build_object(
         'role_id', r.id, 'custom_role', true, 'skipped', true,
         'migration', '20261114180000_extension_scope_names',
         'reason', 'scopes is not a jsonb array of strings')
FROM "Role" r
  WHERE EXISTS (SELECT 1 FROM steps s WHERE r.scopes @> s.holds AND NOT (r.scopes @> s.adds))
    AND NOT CASE WHEN jsonb_typeof(r.scopes) = 'array'
                 THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                                  WHERE jsonb_typeof(e) <> 'string')
                 ELSE false END;

-- Custom role rows: a row holding an old name and not its ext: name gets the ext: name; one audit
-- row per changed row lists every name it got
WITH steps(holds, adds) AS (VALUES
  ('["samples:read"]'::jsonb, '["ext:samples:read"]'::jsonb),
  ('["samples:ingest"]'::jsonb, '["ext:samples:ingest"]'::jsonb),
  ('["samples:curate"]'::jsonb, '["ext:samples:curate"]'::jsonb),
  ('["demo:compliance:read"]'::jsonb, '["ext:compliance:read"]'::jsonb),
  ('["demo:compliance:admin"]'::jsonb, '["ext:compliance:admin"]'::jsonb)
),
wanted AS (
  SELECT r.id AS id, jsonb_agg(DISTINCT s.adds->>0 ORDER BY s.adds->>0) AS added
  FROM "Role" r
  JOIN steps s ON r.scopes @> s.holds AND NOT (r.scopes @> s.adds)
  WHERE CASE WHEN jsonb_typeof(r.scopes) = 'array'
             THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                              WHERE jsonb_typeof(e) <> 'string')
             ELSE false END
  GROUP BY r.id
),
changed AS (
  UPDATE "Role" r
  SET scopes = (SELECT jsonb_agg(x ORDER BY x)
                FROM (SELECT DISTINCT jsonb_array_elements_text(r.scopes || w.added) AS x) t),
      date_modified = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  FROM wanted w
  WHERE r.id = w.id
    AND CASE WHEN jsonb_typeof(r.scopes) = 'array'
             THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                              WHERE jsonb_typeof(e) <> 'string')
             ELSE false END
  RETURNING r.id AS id, w.added AS added
)
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, role_id, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED', c.id,
       jsonb_build_object(
         'role_id', c.id, 'custom_role', true, 'inserted', false,
         'migration', '20261114180000_extension_scope_names',
         'added', c.added)
FROM changed c;

RESET lock_timeout;
