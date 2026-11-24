-- Down for the role-scope migration 20261114200000_admin_explicit_scopes.
--
-- Run by hand, with the code reverted too (or the code default puts the list back for a database
-- without an ADMIN row):
--   psql -1 -f prisma/scripts/down/20261114200000_admin_explicit_scopes.sql
--
-- Downs run in reverse order, the newest first (20261114200000, 20261114180000, 20261114171000,
-- 20261114170000, 20261114160000), each with the revert of the code that shipped with its up:
-- the code defaults (DEFAULT_SYSTEM_ROLE_SCOPES) and the checks change with the data,
-- so a down without its code revert leaves a role reading its scopes back from the code default,
-- or a check asking for a scope nobody holds any more.
--
-- Removes exactly the scopes the up logged (data.added on its ROLE_UPDATED rows) from the ADMIN row;
-- scopes an admin added by hand are kept.
--
-- Where the up inserted the row (data.inserted), there was no row before, and ADMIN read its code
-- default, [system:admin]. The row is deleted when nothing but the logged scopes is left in it, so
-- ADMIN reads its code default again. Where it was edited by hand since, it is kept with the
-- hand-added scopes and system:admin, so the down never leaves admins with less than they had before
-- the migration.
--
-- Only a row whose scopes are a jsonb array of strings is changed; any other ADMIN row is
-- left exactly as it is, with a revert row that says so (data.skipped, data.reason).
--
-- The up's audit rows are kept (the record that it ran). One ROLE_UPDATED row is written
-- for the audit rows it reverts, with data.migration_reverted, data.reverted (their ids),
-- data.removed and data.deleted; a later run skips the audit rows a revert row lists, so a second
-- run logs nothing, and an up run again after a down is reverted from its own audit row only.

SET lock_timeout = '5s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "User" WHERE id = '018b9034-d660-7a20-9135-5794c1eb0bfb') THEN
    RAISE EXCEPTION 'scms-auth: the submissions service account row is missing; it authors the audit rows';
  END IF;
END $$;

-- An ADMIN row whose scopes are not a jsonb array of strings, while the up has audit rows no revert
-- row lists: left as it is, and logged (data.skipped); the audit rows stay unreverted
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED',
       jsonb_build_object(
         'role', 'ADMIN', 'system_role', true,
         'migration_reverted', '20261114200000_admin_explicit_scopes',
         'skipped', true, 'reason', 'scopes is not a jsonb array of strings')
FROM "SystemRoleScope" r
WHERE r.role = 'ADMIN'
  AND NOT CASE WHEN jsonb_typeof(r.scopes) = 'array'
               THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                                WHERE jsonb_typeof(e) <> 'string')
               ELSE false END
  AND EXISTS (
    SELECT 1 FROM "Activity" a
    WHERE a.activity_type = 'ROLE_UPDATED'
      AND a.data->>'migration' = '20261114200000_admin_explicit_scopes'
      AND a.data ? 'added'
      AND NOT EXISTS (
        SELECT 1 FROM "Activity" v
        WHERE v.activity_type = 'ROLE_UPDATED'
          AND v.data->>'migration_reverted' = '20261114200000_admin_explicit_scopes'
          AND v.data->'reverted' ? a.id));

WITH now_iso AS (
  SELECT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS t
),
-- the up's audit rows this down has not reverted yet (a revert row lists the ones it reverted)
log AS (
  SELECT array_agg(DISTINCT a.id ORDER BY a.id) AS ids,
         jsonb_agg(DISTINCT x.scope ORDER BY x.scope) AS added,
         bool_or((a.data->>'inserted')::boolean) AS inserted
  FROM "Activity" a, jsonb_array_elements_text(a.data->'added') AS x(scope)
  WHERE a.activity_type = 'ROLE_UPDATED'
    AND a.data->>'migration' = '20261114200000_admin_explicit_scopes'
    AND (a.data->>'system_role')::boolean
    AND a.data->>'role' = 'ADMIN'
    AND NOT EXISTS (
      SELECT 1 FROM "Activity" v
      WHERE v.activity_type = 'ROLE_UPDATED'
        AND v.data->>'migration_reverted' = '20261114200000_admin_explicit_scopes'
        AND v.data->'reverted' ? a.id)
  HAVING count(*) > 0
),
-- what the down takes out: the logged scopes, but system:admin where the up inserted the row
taken AS (
  SELECT CASE WHEN l.inserted
              THEN ARRAY(SELECT jsonb_array_elements_text(l.added - 'system:admin'))
              ELSE ARRAY(SELECT jsonb_array_elements_text(l.added)) END AS scopes,
         l.inserted
  FROM log l
),
target AS (
  SELECT r.role, r.scopes AS before, r.scopes - k.scopes AS after,
         k.inserted AND (r.scopes - k.scopes) - 'system:admin' = '[]'::jsonb AS remove_row
  FROM "SystemRoleScope" r, taken k
  WHERE r.role = 'ADMIN'
    AND CASE WHEN jsonb_typeof(r.scopes) = 'array'
             THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                              WHERE jsonb_typeof(e) <> 'string')
             ELSE false END
    AND (r.scopes ?| k.scopes OR (k.inserted AND (r.scopes - k.scopes) - 'system:admin' = '[]'::jsonb))
),
odd AS (
  SELECT r.role FROM "SystemRoleScope" r
  WHERE r.role = 'ADMIN'
    AND NOT CASE WHEN jsonb_typeof(r.scopes) = 'array'
                 THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                                  WHERE jsonb_typeof(e) <> 'string')
                 ELSE false END
),
removed AS (
  DELETE FROM "SystemRoleScope" r USING target g
  WHERE r.role = g.role AND g.remove_row
  RETURNING r.role
),
trimmed AS (
  UPDATE "SystemRoleScope" r
  SET scopes = g.after,
      date_modified = (SELECT t FROM now_iso)
  FROM target g
  WHERE r.role = g.role AND NOT g.remove_row
  RETURNING r.role
)
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, data)
SELECT gen_random_uuid()::text, n.t, n.t, '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED',
       jsonb_build_object(
         'role', 'ADMIN', 'system_role', true,
         'migration_reverted', '20261114200000_admin_explicit_scopes',
         'reverted', to_jsonb(l.ids),
         'removed', CASE WHEN g.role IS NULL THEN '[]'::jsonb
                         WHEN g.remove_row THEN g.before
                         ELSE (SELECT coalesce(jsonb_agg(x ORDER BY x), '[]'::jsonb)
                               FROM jsonb_array_elements_text(g.before) x
                               WHERE NOT g.after ? x) END,
         'deleted', coalesce(g.remove_row, false))
FROM log l LEFT JOIN target g ON true, now_iso n
-- an ADMIN row that is not an array of strings is left to the skip row above, and stays unreverted
WHERE NOT EXISTS (SELECT 1 FROM odd);

-- lock_timeout is session-level: reset it for whatever runs next in this session
RESET lock_timeout;
