-- scms-auth:add-scopes target=holders-of holds=site:submissions:read add=site:read
--
-- Private-site API reads (access.read, behind withSecureSiteContext GETs) ask
-- for site:read in place of site:submissions:read. A raw scope on a SystemRoleScope or Role row is
-- an all grant, so every such row holding the old scope and not the new one gets site:read, and
-- nobody loses a read. Built-in site roles hold both or neither; no code default holds the old
-- scope. Additive only: one ROLE_UPDATED Activity row per changed row, authored by the submissions
-- service account. Down: prisma/scripts/down/20261114160000_private_site_read_scope.sql
-- (run by hand).
--
-- Only a row whose scopes are a jsonb array of strings is changed: the helpers read any
-- other value as no scopes (a system role) or ignore the role (a custom role), so merging into it
-- would make it grant. Such a row that holds the old scope and not the new one is left exactly as
-- it is, and one ROLE_UPDATED row records the skip (data.skipped, data.reason; no data.added).

SET lock_timeout = '5s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "User" WHERE id = '018b9034-d660-7a20-9135-5794c1eb0bfb') THEN
    RAISE EXCEPTION 'scms-auth: the submissions service account row is missing; it authors the audit rows';
  END IF;
END $$;

-- System role rows whose scopes are not a jsonb array of strings: left as they are, and logged
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED',
       jsonb_build_object(
         'role', r.role, 'system_role', true, 'skipped', true,
         'migration', '20261114160000_private_site_read_scope',
         'reason', 'scopes is not a jsonb array of strings')
FROM "SystemRoleScope" r
  WHERE r.scopes @> '["site:submissions:read"]'::jsonb
    AND NOT (r.scopes @> '["site:read"]'::jsonb)
    AND NOT CASE WHEN jsonb_typeof(r.scopes) = 'array'
                 THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                                  WHERE jsonb_typeof(e) <> 'string')
                 ELSE false END;

-- System role rows
WITH changed AS (
  UPDATE "SystemRoleScope" r
  SET scopes = (SELECT jsonb_agg(s ORDER BY s)
                FROM (SELECT DISTINCT jsonb_array_elements_text(r.scopes || '["site:read"]'::jsonb) AS s) t),
      date_modified = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  WHERE r.scopes @> '["site:submissions:read"]'::jsonb
    AND NOT (r.scopes @> '["site:read"]'::jsonb)
    AND CASE WHEN jsonb_typeof(r.scopes) = 'array'
             THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                              WHERE jsonb_typeof(e) <> 'string')
             ELSE false END
  RETURNING r.role
)
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED',
       jsonb_build_object(
         'role', c.role, 'system_role', true, 'inserted', false,
         'migration', '20261114160000_private_site_read_scope',
         'added', '["site:read"]'::jsonb)
FROM changed c;

-- Custom role rows whose scopes are not a jsonb array of strings: left as they are, and logged
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, role_id, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED', r.id,
       jsonb_build_object(
         'role_id', r.id, 'custom_role', true, 'skipped', true,
         'migration', '20261114160000_private_site_read_scope',
         'reason', 'scopes is not a jsonb array of strings')
FROM "Role" r
  WHERE r.scopes @> '["site:submissions:read"]'::jsonb
    AND NOT (r.scopes @> '["site:read"]'::jsonb)
    AND NOT CASE WHEN jsonb_typeof(r.scopes) = 'array'
                 THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                                  WHERE jsonb_typeof(e) <> 'string')
                 ELSE false END;

-- Custom role rows
WITH changed AS (
  UPDATE "Role" r
  SET scopes = (SELECT jsonb_agg(s ORDER BY s)
                FROM (SELECT DISTINCT jsonb_array_elements_text(r.scopes || '["site:read"]'::jsonb) AS s) t),
      date_modified = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  WHERE r.scopes @> '["site:submissions:read"]'::jsonb
    AND NOT (r.scopes @> '["site:read"]'::jsonb)
    AND CASE WHEN jsonb_typeof(r.scopes) = 'array'
             THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                              WHERE jsonb_typeof(e) <> 'string')
             ELSE false END
  RETURNING r.id
)
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, role_id, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED', c.id,
       jsonb_build_object(
         'role_id', c.id, 'custom_role', true, 'inserted', false,
         'migration', '20261114160000_private_site_read_scope',
         'added', '["site:read"]'::jsonb)
FROM changed c;

-- lock_timeout is session-level: reset it for the migrations that run after this one
RESET lock_timeout;
