-- scms-auth:add-scopes target=system_role role=ADMIN scopes=system:peers:manage,system:peers:read
--
-- System → Peers asks for system:peers:read, and its actions for system:peers:manage, like every
-- other System screen. ADMIN holds every System scope (ADMIN_SYSTEM_SCOPES), so it gets
-- these two; no other role does. The code default (DEFAULT_SYSTEM_ROLE_SCOPES) changes in the same
-- commit.
--
-- Additive only: one ROLE_UPDATED Activity row for the ADMIN row if it changed, authored by the
-- submissions service account. Down: prisma/scripts/down/20261119140000_peers_scopes.sql (run by hand only).
--
-- Only a row whose scopes are a jsonb array of strings is changed: the helpers read any other value
-- as no scopes, so merging into it would make it grant. Such a row is left exactly as it is, and
-- one ROLE_UPDATED row records the skip (data.skipped, data.reason; no data.added).

SET lock_timeout = '5s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "User" WHERE id = '018b9034-d660-7a20-9135-5794c1eb0bfb') THEN
    RAISE EXCEPTION 'scms-auth: the submissions service account row is missing; it authors the audit rows';
  END IF;
END $$;

-- Step 1, skipped: the ADMIN row when its scopes are not an array of strings
WITH wanted AS (SELECT '["system:peers:manage","system:peers:read"]'::jsonb AS scopes)
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED',
       jsonb_build_object(
         'role', r.role, 'system_role', true, 'skipped', true,
         'migration', '20261119140000_peers_scopes',
         'reason', 'scopes is not a jsonb array of strings')
FROM "SystemRoleScope" r, wanted w
  WHERE r.role = 'ADMIN' AND NOT (r.scopes @> w.scopes)
    AND NOT CASE WHEN jsonb_typeof(r.scopes) = 'array'
                 THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                                  WHERE jsonb_typeof(e) <> 'string')
                 ELSE false END;

-- Step 1, the ADMIN system role row (a missing row is left missing: the code default
-- carries the same scopes)
WITH wanted AS (SELECT '["system:peers:manage","system:peers:read"]'::jsonb AS scopes),
before AS (SELECT role, scopes FROM "SystemRoleScope" WHERE role = 'ADMIN'),
changed AS (
  UPDATE "SystemRoleScope" r
  SET scopes = (SELECT jsonb_agg(s ORDER BY s)
                FROM (SELECT DISTINCT jsonb_array_elements_text(r.scopes || w.scopes) AS s) t),
      date_modified = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  FROM wanted w
  WHERE r.role = 'ADMIN' AND NOT (r.scopes @> w.scopes)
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
         'migration', '20261119140000_peers_scopes',
         'added', (SELECT coalesce(jsonb_agg(x ORDER BY x), '[]'::jsonb)
                   FROM jsonb_array_elements_text((SELECT scopes FROM wanted)) x
                   WHERE NOT (SELECT b.scopes FROM before b) ? x))
FROM changed c;

-- lock_timeout is session-level: reset it for the migrations that run after this one
RESET lock_timeout;
