-- Down for the role-scope migration 20261211120000_database_scope (System → Database scope).
--
-- Run by hand:
--   psql -1 -f prisma/scripts/down/20261211120000_database_scope.sql
--
-- Run it with the revert of the code that shipped with its up: the code default
-- (DEFAULT_SYSTEM_ROLE_SCOPES) and the Database check changes with the data.
--
-- Removes exactly the scopes the up logged (data.added on its ROLE_UPDATED rows) from the ADMIN row,
-- if it still holds them; scopes an admin added by hand are kept. The up's audit rows are kept, and
-- one ROLE_UPDATED row is written with data.migration_reverted, data.reverted and data.removed. A
-- later run skips the audit rows a revert row lists, so running the down twice takes nothing an
-- admin added back by hand in between. A row whose scopes are not a jsonb array of strings is left
-- as it is, and its revert row says so (data.skipped, data.reason).

SET lock_timeout = '5s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "User" WHERE id = '018b9034-d660-7a20-9135-5794c1eb0bfb') THEN
    RAISE EXCEPTION 'scms-auth: the submissions service account row is missing; it authors the audit rows';
  END IF;
END $$;

-- System role rows
WITH log AS (
  SELECT a.data->>'role' AS key,
         array_agg(DISTINCT a.id ORDER BY a.id) AS ids,
         jsonb_agg(DISTINCT x.scope ORDER BY x.scope) AS added
  FROM "Activity" a, jsonb_array_elements_text(a.data->'added') AS x(scope)
  WHERE a.activity_type = 'ROLE_UPDATED'
    AND a.data->>'migration' = '20261211120000_database_scope'
    AND (a.data->>'system_role')::boolean
    AND NOT coalesce((a.data->>'inserted')::boolean, false)
    AND NOT coalesce((a.data->>'skipped')::boolean, false)
    AND NOT EXISTS (
      SELECT 1 FROM "Activity" v
      WHERE v.activity_type = 'ROLE_UPDATED'
        AND v.data->>'migration_reverted' = '20261211120000_database_scope'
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
  SET scopes = r.scopes - ARRAY(SELECT jsonb_array_elements_text(g.added)),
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
           'migration_reverted', '20261211120000_database_scope',
           'reverted', to_jsonb(g.ids),
           'removed', (SELECT coalesce(jsonb_agg(x ORDER BY x), '[]'::jsonb)
                       FROM jsonb_array_elements_text(g.added) x
                       WHERE g.strings AND g.before ? x))
         ELSE jsonb_build_object(
           'role', g.key, 'system_role', true,
           'migration_reverted', '20261211120000_database_scope',
           'skipped', true,
           'reason', 'scopes is not a jsonb array of strings')
       END
FROM target g;

-- lock_timeout is session-level: reset it for whatever runs next in this session
RESET lock_timeout;
