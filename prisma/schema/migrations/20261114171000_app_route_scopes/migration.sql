-- scms-auth:add-scopes target=system_role role=USER scopes=app:help:request,app:users:search
-- scms-auth:add-scopes target=system_role role=SERVICE scopes=app:help:request,app:users:search
--
-- These app routes ask for a scope:
-- POST /app/search/users asks for app:users:search, POST /app/request-help for app:help:request
-- (and /app/works/new/site/:siteName for work:create, which USER and SERVICE hold). Every role
-- that reached them holds it after this migration; SERVICE gets them too, as it can reach the
-- routes with its token; a real user whose system role is ANON does not. The code defaults
-- (DEFAULT_SYSTEM_ROLE_SCOPES) change in the same commit.
--
-- Additive only: one ROLE_UPDATED Activity row per changed row, authored by the submissions service
-- account. Down: prisma/scripts/down/20261114171000_app_route_scopes.sql (run by hand).
--
-- Only a row whose scopes are a jsonb array of strings is changed: the helpers read any
-- other value as no scopes, so merging into it would make it grant. A row a step would change that
-- holds anything else is left exactly as it is, and one ROLE_UPDATED row records the skip
-- (data.skipped, data.reason; no data.added).

SET lock_timeout = '5s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "User" WHERE id = '018b9034-d660-7a20-9135-5794c1eb0bfb') THEN
    RAISE EXCEPTION 'scms-auth: the submissions service account row is missing; it authors the audit rows';
  END IF;
END $$;

-- Step 1, skipped: the USER row when its scopes are not an array of strings
WITH wanted AS (SELECT '["app:help:request","app:users:search"]'::jsonb AS scopes)
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED',
       jsonb_build_object(
         'role', r.role, 'system_role', true, 'skipped', true,
         'migration', '20261114171000_app_route_scopes',
         'reason', 'scopes is not a jsonb array of strings')
FROM "SystemRoleScope" r, wanted w
  WHERE r.role = 'USER' AND NOT (r.scopes @> w.scopes)
    AND NOT CASE WHEN jsonb_typeof(r.scopes) = 'array'
                 THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                                  WHERE jsonb_typeof(e) <> 'string')
                 ELSE false END;

-- Step 1, the USER system role row (a missing row is left missing: the code default
-- carries the same scopes)
WITH wanted AS (SELECT '["app:help:request","app:users:search"]'::jsonb AS scopes),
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
         'migration', '20261114171000_app_route_scopes',
         'added', (SELECT coalesce(jsonb_agg(x ORDER BY x), '[]'::jsonb)
                   FROM jsonb_array_elements_text((SELECT scopes FROM wanted)) x
                   WHERE NOT (SELECT b.scopes FROM before b) ? x))
FROM changed c;

-- Step 2, skipped: the SERVICE row when its scopes are not an array of strings
WITH wanted AS (SELECT '["app:help:request","app:users:search"]'::jsonb AS scopes)
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED',
       jsonb_build_object(
         'role', r.role, 'system_role', true, 'skipped', true,
         'migration', '20261114171000_app_route_scopes',
         'reason', 'scopes is not a jsonb array of strings')
FROM "SystemRoleScope" r, wanted w
  WHERE r.role = 'SERVICE' AND NOT (r.scopes @> w.scopes)
    AND NOT CASE WHEN jsonb_typeof(r.scopes) = 'array'
                 THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                                  WHERE jsonb_typeof(e) <> 'string')
                 ELSE false END;

-- Step 2, the SERVICE system role row (a missing row is left missing: the code default
-- carries the same scopes)
WITH wanted AS (SELECT '["app:help:request","app:users:search"]'::jsonb AS scopes),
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
         'migration', '20261114171000_app_route_scopes',
         'added', (SELECT coalesce(jsonb_agg(x ORDER BY x), '[]'::jsonb)
                   FROM jsonb_array_elements_text((SELECT scopes FROM wanted)) x
                   WHERE NOT (SELECT b.scopes FROM before b) ? x))
FROM changed c;

-- lock_timeout is session-level: reset it for the migrations that run after this one
RESET lock_timeout;
