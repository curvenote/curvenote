-- Down for the role-scope migration 20261114180000_extension_scope_names.
--
-- Run by hand:
--   psql -1 -f prisma/scripts/down/20261114180000_extension_scope_names.sql
--
-- Downs run in reverse order, the newest first (20261114200000, 20261114180000, 20261114171000,
-- 20261114170000, 20261114160000), each with the revert of the code that shipped with its up:
-- the code defaults (DEFAULT_SYSTEM_ROLE_SCOPES) and the checks change with the data,
-- so a down without its code revert leaves a role reading its scopes back from the code default,
-- or a check asking for a scope nobody holds any more.
--
-- Removes exactly the scopes the up logged (data.added on its ROLE_UPDATED rows) from each row it
-- changed and that still holds them; scopes an admin added by hand are kept, and so are the legacy
-- names, which the up never touched. The role editor stores a legacy name as its ext: name, so a row
-- saved after the up may hold the ext: name only: when the down takes out an ext: name whose legacy
-- name is no longer on the row, it puts the legacy name back (data.restored on its revert row), so
-- a role never ends with less than before the migration. The up logs one row per
-- changed row; the logged scopes are still gathered per row, so a second run of the up (which logs
-- only what it added) is reverted too.
-- The up inserts no row, so none is deleted. The up's audit rows are kept (the record that
-- it ran), and one ROLE_UPDATED row per row the up changed is written with data.migration_reverted,
-- data.reverted (the ids of the up's audit rows it reverts) and data.removed (empty when the row no
-- longer held any of them). A later run skips the audit rows a revert row lists, so running
-- the down twice never takes a scope an admin added back by hand in between, and an up run again
-- after a down is reverted from its own audit rows only.
--
-- Only a row whose scopes are a jsonb array of strings is changed; any other row is left
-- exactly as it is and its revert row says so (data.skipped, data.reason). The up's skip rows
-- (data.skipped) added nothing, so there is nothing to take back for them.

SET lock_timeout = '5s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "User" WHERE id = '018b9034-d660-7a20-9135-5794c1eb0bfb') THEN
    RAISE EXCEPTION 'scms-auth: the submissions service account row is missing; it authors the audit rows';
  END IF;
END $$;

-- System role rows
WITH names(legacy, ext) AS (VALUES
  ('samples:read', 'ext:samples:read'),
  ('samples:ingest', 'ext:samples:ingest'),
  ('samples:curate', 'ext:samples:curate'),
  ('demo:compliance:read', 'ext:compliance:read'),
  ('demo:compliance:admin', 'ext:compliance:admin')
),
log AS (
  SELECT a.data->>'role' AS key,
         array_agg(DISTINCT a.id ORDER BY a.id) AS ids,
         jsonb_agg(DISTINCT x.scope ORDER BY x.scope) AS added
  FROM "Activity" a, jsonb_array_elements_text(a.data->'added') AS x(scope)
  WHERE a.activity_type = 'ROLE_UPDATED'
    AND a.data->>'migration' = '20261114180000_extension_scope_names'
    AND (a.data->>'system_role')::boolean
    AND NOT coalesce((a.data->>'inserted')::boolean, false)
    AND NOT coalesce((a.data->>'skipped')::boolean, false)
    AND NOT EXISTS (
      SELECT 1 FROM "Activity" v
      WHERE v.activity_type = 'ROLE_UPDATED'
        AND v.data->>'migration_reverted' = '20261114180000_extension_scope_names'
        AND v.data->'reverted' ? a.id)
  GROUP BY a.data->>'role'
),
target AS (
  SELECT l.key, l.ids, l.added, r.scopes AS before,
         r.scopes IS NULL AS missing,
         coalesce(CASE WHEN jsonb_typeof(r.scopes) = 'array'
                       THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                                        WHERE jsonb_typeof(e) <> 'string')
                       ELSE false END, false) AS strings
  FROM log l LEFT JOIN "SystemRoleScope" r ON r.role::text = l.key
),
reverted AS (
  UPDATE "SystemRoleScope" r
  SET scopes = (r.scopes - ARRAY(SELECT jsonb_array_elements_text(g.added)))
               || coalesce((SELECT jsonb_agg(n.legacy ORDER BY n.legacy) FROM names n
                            WHERE g.added ? n.ext AND r.scopes ? n.ext
                              AND NOT r.scopes ? n.legacy), '[]'::jsonb),
      date_modified = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  FROM target g
  WHERE r.role::text = g.key AND g.strings
    AND r.scopes ?| ARRAY(SELECT jsonb_array_elements_text(g.added))
    AND CASE WHEN jsonb_typeof(r.scopes) = 'array'
         THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                          WHERE jsonb_typeof(e) <> 'string')
         ELSE false END
  RETURNING r.scopes
)
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED',
       CASE WHEN g.strings OR g.missing
         THEN jsonb_build_object(
           'role', g.key, 'system_role', true,
           'migration_reverted', '20261114180000_extension_scope_names',
           'reverted', to_jsonb(g.ids),
           'removed', (SELECT coalesce(jsonb_agg(x ORDER BY x), '[]'::jsonb)
                       FROM jsonb_array_elements_text(g.added) x
                       WHERE g.strings AND g.before ? x),
         'restored', (SELECT coalesce(jsonb_agg(n.legacy ORDER BY n.legacy), '[]'::jsonb)
                      FROM names n
                      WHERE g.added ? n.ext AND g.before ? n.ext AND NOT g.before ? n.legacy))
         ELSE jsonb_build_object(
           'role', g.key, 'system_role', true,
           'migration_reverted', '20261114180000_extension_scope_names',
           'skipped', true,
           'reason', 'scopes is not a jsonb array of strings')
       END
FROM target g;

-- Custom role rows
WITH names(legacy, ext) AS (VALUES
  ('samples:read', 'ext:samples:read'),
  ('samples:ingest', 'ext:samples:ingest'),
  ('samples:curate', 'ext:samples:curate'),
  ('demo:compliance:read', 'ext:compliance:read'),
  ('demo:compliance:admin', 'ext:compliance:admin')
),
log AS (
  SELECT a.role_id AS key,
         array_agg(DISTINCT a.id ORDER BY a.id) AS ids,
         jsonb_agg(DISTINCT x.scope ORDER BY x.scope) AS added
  FROM "Activity" a, jsonb_array_elements_text(a.data->'added') AS x(scope)
  WHERE a.activity_type = 'ROLE_UPDATED'
    AND a.data->>'migration' = '20261114180000_extension_scope_names'
    AND (a.data->>'custom_role')::boolean
    AND NOT coalesce((a.data->>'inserted')::boolean, false)
    AND NOT coalesce((a.data->>'skipped')::boolean, false)
    AND NOT EXISTS (
      SELECT 1 FROM "Activity" v
      WHERE v.activity_type = 'ROLE_UPDATED'
        AND v.data->>'migration_reverted' = '20261114180000_extension_scope_names'
        AND v.data->'reverted' ? a.id)
  GROUP BY a.role_id
),
target AS (
  SELECT l.key, l.ids, l.added, r.scopes AS before,
         r.scopes IS NULL AS missing,
         coalesce(CASE WHEN jsonb_typeof(r.scopes) = 'array'
                       THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                                        WHERE jsonb_typeof(e) <> 'string')
                       ELSE false END, false) AS strings
  FROM log l LEFT JOIN "Role" r ON r.id = l.key
),
reverted AS (
  UPDATE "Role" r
  SET scopes = (r.scopes - ARRAY(SELECT jsonb_array_elements_text(g.added)))
               || coalesce((SELECT jsonb_agg(n.legacy ORDER BY n.legacy) FROM names n
                            WHERE g.added ? n.ext AND r.scopes ? n.ext
                              AND NOT r.scopes ? n.legacy), '[]'::jsonb),
      date_modified = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  FROM target g
  WHERE r.id = g.key AND g.strings
    AND r.scopes ?| ARRAY(SELECT jsonb_array_elements_text(g.added))
    AND CASE WHEN jsonb_typeof(r.scopes) = 'array'
         THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                          WHERE jsonb_typeof(e) <> 'string')
         ELSE false END
  RETURNING r.scopes
)
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, role_id, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED', CASE WHEN g.missing THEN NULL ELSE g.key END,
       CASE WHEN g.strings OR g.missing
         THEN jsonb_build_object(
           'role_id', g.key, 'custom_role', true,
           'migration_reverted', '20261114180000_extension_scope_names',
           'reverted', to_jsonb(g.ids),
           'removed', (SELECT coalesce(jsonb_agg(x ORDER BY x), '[]'::jsonb)
                       FROM jsonb_array_elements_text(g.added) x
                       WHERE g.strings AND g.before ? x),
         'restored', (SELECT coalesce(jsonb_agg(n.legacy ORDER BY n.legacy), '[]'::jsonb)
                      FROM names n
                      WHERE g.added ? n.ext AND g.before ? n.ext AND NOT g.before ? n.legacy))
         ELSE jsonb_build_object(
           'role_id', g.key, 'custom_role', true,
           'migration_reverted', '20261114180000_extension_scope_names',
           'skipped', true,
           'reason', 'scopes is not a jsonb array of strings')
       END
FROM target g;

-- lock_timeout is session-level: reset it for whatever runs next in this session
RESET lock_timeout;
