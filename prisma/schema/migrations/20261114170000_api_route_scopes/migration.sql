-- scms-auth:add-scopes target=holders-of holds=work:create add=app:works:create-draft
-- scms-auth:add-scopes target=system_role role=USER scopes=app:routers:create,app:uploads:create,job:create:cli-check,work:create
-- scms-auth:add-scopes target=system_role role=SERVICE scopes=app:routers:create,app:uploads:create,app:works:create-draft,job:create:cli-check
--
-- These /v1 endpoints ask for a scope (work:list, work:create, work:read on the work,
-- app:uploads:create, app:routers:create, job:create:cli-check). Every role that reached them holds
-- it after this migration; a real user whose system role is ANON does not.
--
-- Step 1 runs before USER gains work:create: the /app/works new-draft intent and the site upload
-- options move from work:create to app:works:create-draft, so every row that
-- held work:create (SERVICE, custom roles; a raw scope on a row is an all grant) gets the new
-- scope and nobody gains the intent. A row whose work:create this migration added (USER, on a
-- second run) is skipped. Steps 2 and 3 add the new scopes to the USER and SERVICE rows
-- (SERVICE gets every scope a USER gets for a route it can reach); the code
-- defaults (DEFAULT_SYSTEM_ROLE_SCOPES) change in the same commit.
--
-- Additive only: one ROLE_UPDATED Activity row per changed row and step, authored by the
-- submissions service account. Down: prisma/scripts/down/20261114170000_api_route_scopes.sql
-- (run by hand).
--
-- Only a row whose scopes are a jsonb array of strings is changed: the helpers read any
-- other value as no scopes (a system role) or ignore the role (a custom role), so merging into it
-- would make it grant. A row a step would change that holds anything else is left exactly as it
-- is, and one ROLE_UPDATED row records the skip (data.skipped, data.reason; no data.added).

SET lock_timeout = '5s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "User" WHERE id = '018b9034-d660-7a20-9135-5794c1eb0bfb') THEN
    RAISE EXCEPTION 'scms-auth: the submissions service account row is missing; it authors the audit rows';
  END IF;
END $$;

-- Step 1, skipped: system role rows holding work:create whose scopes are not an array of strings
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED',
       jsonb_build_object(
         'role', r.role, 'system_role', true, 'skipped', true,
         'migration', '20261114170000_api_route_scopes',
         'reason', 'scopes is not a jsonb array of strings')
FROM "SystemRoleScope" r
  WHERE r.scopes @> '["work:create"]'::jsonb
    AND NOT (r.scopes @> '["app:works:create-draft"]'::jsonb)
    AND NOT CASE WHEN jsonb_typeof(r.scopes) = 'array'
                 THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                                  WHERE jsonb_typeof(e) <> 'string')
                 ELSE false END;

-- Step 1, system role rows holding work:create
WITH changed AS (
  UPDATE "SystemRoleScope" r
  SET scopes = (SELECT jsonb_agg(s ORDER BY s)
                FROM (SELECT DISTINCT jsonb_array_elements_text(r.scopes || '["app:works:create-draft"]'::jsonb) AS s) t),
      date_modified = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  WHERE r.scopes @> '["work:create"]'::jsonb
    AND NOT (r.scopes @> '["app:works:create-draft"]'::jsonb)
    -- a row whose work:create came from step 2 of an earlier run never held it before
    AND NOT EXISTS (
      SELECT 1 FROM "Activity" a
      WHERE a.activity_type = 'ROLE_UPDATED'
        AND a.data->>'migration' = '20261114170000_api_route_scopes'
        AND (a.data->>'system_role')::boolean
        AND a.data->>'role' = r.role::text
        AND a.data->'added' ? 'work:create'
    )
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
         'migration', '20261114170000_api_route_scopes',
         'added', '["app:works:create-draft"]'::jsonb)
FROM changed c;

-- Step 1, skipped: custom role rows holding work:create whose scopes are not an array of strings
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, role_id, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED', r.id,
       jsonb_build_object(
         'role_id', r.id, 'custom_role', true, 'skipped', true,
         'migration', '20261114170000_api_route_scopes',
         'reason', 'scopes is not a jsonb array of strings')
FROM "Role" r
  WHERE r.scopes @> '["work:create"]'::jsonb
    AND NOT (r.scopes @> '["app:works:create-draft"]'::jsonb)
    AND NOT CASE WHEN jsonb_typeof(r.scopes) = 'array'
                 THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                                  WHERE jsonb_typeof(e) <> 'string')
                 ELSE false END;

-- Step 1, custom role rows holding work:create
WITH changed AS (
  UPDATE "Role" r
  SET scopes = (SELECT jsonb_agg(s ORDER BY s)
                FROM (SELECT DISTINCT jsonb_array_elements_text(r.scopes || '["app:works:create-draft"]'::jsonb) AS s) t),
      date_modified = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  WHERE r.scopes @> '["work:create"]'::jsonb
    AND NOT (r.scopes @> '["app:works:create-draft"]'::jsonb)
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
         'migration', '20261114170000_api_route_scopes',
         'added', '["app:works:create-draft"]'::jsonb)
FROM changed c;

-- Step 2, skipped: the USER row when its scopes are not an array of strings
WITH wanted AS (SELECT '["app:routers:create","app:uploads:create","job:create:cli-check","work:create"]'::jsonb AS scopes)
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED',
       jsonb_build_object(
         'role', r.role, 'system_role', true, 'skipped', true,
         'migration', '20261114170000_api_route_scopes',
         'reason', 'scopes is not a jsonb array of strings')
FROM "SystemRoleScope" r, wanted w
  WHERE r.role = 'USER' AND NOT (r.scopes @> w.scopes)
    AND NOT CASE WHEN jsonb_typeof(r.scopes) = 'array'
                 THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                                  WHERE jsonb_typeof(e) <> 'string')
                 ELSE false END;

-- Step 2, the USER system role row (a missing row is left missing: the code default
-- carries the same scopes)
WITH wanted AS (SELECT '["app:routers:create","app:uploads:create","job:create:cli-check","work:create"]'::jsonb AS scopes),
before AS (SELECT role, scopes FROM "SystemRoleScope" WHERE role = 'USER'),
changed AS (
  UPDATE "SystemRoleScope" r
  SET scopes = (SELECT jsonb_agg(s ORDER BY s)
                FROM (SELECT DISTINCT jsonb_array_elements_text(r.scopes || w.scopes) AS s) t),
      date_modified = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  FROM wanted w
  WHERE r.role = 'USER' AND NOT (r.scopes @> w.scopes)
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
         'migration', '20261114170000_api_route_scopes',
         'added', (SELECT coalesce(jsonb_agg(x ORDER BY x), '[]'::jsonb)
                   FROM jsonb_array_elements_text((SELECT scopes FROM wanted)) x
                   WHERE NOT (SELECT b.scopes FROM before b) ? x))
FROM changed c;

-- Step 3, skipped: the SERVICE row when its scopes are not an array of strings
WITH wanted AS (SELECT '["app:routers:create","app:uploads:create","app:works:create-draft","job:create:cli-check"]'::jsonb AS scopes)
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED',
       jsonb_build_object(
         'role', r.role, 'system_role', true, 'skipped', true,
         'migration', '20261114170000_api_route_scopes',
         'reason', 'scopes is not a jsonb array of strings')
FROM "SystemRoleScope" r, wanted w
  WHERE r.role = 'SERVICE' AND NOT (r.scopes @> w.scopes)
    AND NOT CASE WHEN jsonb_typeof(r.scopes) = 'array'
                 THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                                  WHERE jsonb_typeof(e) <> 'string')
                 ELSE false END;

-- Step 3, the SERVICE system role row (a missing row is left missing: the code default
-- carries the same scopes)
WITH wanted AS (SELECT '["app:routers:create","app:uploads:create","app:works:create-draft","job:create:cli-check"]'::jsonb AS scopes),
before AS (SELECT role, scopes FROM "SystemRoleScope" WHERE role = 'SERVICE'),
changed AS (
  UPDATE "SystemRoleScope" r
  SET scopes = (SELECT jsonb_agg(s ORDER BY s)
                FROM (SELECT DISTINCT jsonb_array_elements_text(r.scopes || w.scopes) AS s) t),
      date_modified = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  FROM wanted w
  WHERE r.role = 'SERVICE' AND NOT (r.scopes @> w.scopes)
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
         'migration', '20261114170000_api_route_scopes',
         'added', (SELECT coalesce(jsonb_agg(x ORDER BY x), '[]'::jsonb)
                   FROM jsonb_array_elements_text((SELECT scopes FROM wanted)) x
                   WHERE NOT (SELECT b.scopes FROM before b) ? x))
FROM changed c;

-- lock_timeout is session-level: reset it for the migrations that run after this one
RESET lock_timeout;
