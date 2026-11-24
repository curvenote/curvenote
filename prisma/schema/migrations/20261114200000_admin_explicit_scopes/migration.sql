-- scms-auth:add-scopes target=system_role role=ADMIN scopes=app:analytics:exclude,app:dashboard:feature,app:editor:feature,app:help:request,app:platform:admin,app:routers:create,app:settings:account:read,app:settings:account:update,app:settings:emails:read,app:settings:emails:update,app:settings:feature,app:settings:linked-accounts:manage,app:settings:linked-accounts:read,app:settings:tokens:manage,app:settings:tokens:read,app:sites:doi:feature,app:sites:feature,app:sites:read,app:sites:request,app:uploads:create,app:users:search,app:works:archive:feature,app:works:checks:feature,app:works:component-extract,app:works:create-draft,app:works:export,app:works:feature,app:works:submit-to-site,app:works:upload,app:works:web-article-preview,ext:compliance:admin,ext:compliance:read,ext:samples:curate,ext:samples:ingest,ext:samples:read,job:create:cli-check,site:analytics:list,site:analytics:read,site:collections:create,site:collections:delete,site:collections:list,site:collections:read,site:collections:update,site:compute:read,site:compute:update,site:create,site:details,site:doi:configure,site:doi:read,site:doi:register,site:domains:create,site:domains:delete,site:domains:list,site:domains:update,site:forms:create,site:forms:delete,site:forms:list,site:forms:read,site:forms:update,site:kinds:create,site:kinds:delete,site:kinds:list,site:kinds:read,site:kinds:update,site:list,site:read,site:service-account:create,site:service-account:delete,site:service-account:list,site:service-account:read,site:service-account:tokens:create,site:service-account:tokens:delete,site:submissions:create,site:submissions:delete,site:submissions:list,site:submissions:publishing,site:submissions:read,site:submissions:update,site:submissions:versions:create,site:tags:create,site:tags:delete,site:tags:list,site:tags:read,site:tags:update,site:update,site:users,site:users:admin,site:users:create,site:users:delete,site:users:list,site:users:update,system:admin,system:analytics:manage,system:analytics:read,system:compute-hubs:manage,system:compute-hubs:read,system:cron:manage,system:cron:read,system:csp-reports:manage,system:csp-reports:read,system:design:read,system:doi:override-lock,system:doi:roles:manage,system:email:test,system:jobs:manage,system:jobs:read,system:migrate:run,system:roles:manage,system:roles:read,system:services:test,system:sites:doi-prefix:manage,system:storage:manage,system:storage:read,system:submissions:manage,system:system-roles:manage,system:users:manage,system:users:read,system:works:users:manage,work:archive,work:checks:dispatch,work:checks:read,work:create,work:delete,work:list,work:read,work:submissions:create,work:submissions:delete,work:submissions:list,work:submissions:read,work:submissions:submit,work:submissions:update,work:submissions:versions:create,work:update,work:users:read,work:users:update
--
-- The ADMIN role's scopes become data. The code default
-- (DEFAULT_SYSTEM_ROLE_SCOPES) becomes ADMIN_SYSTEM_SCOPES (src/backend/adminScopes.ts) in the same
-- commit: 130 core scopes and the extension groups of extensionAdminScopes.json, 135 in all, each an
-- all grant. The list holds every extension's scopes as literal strings: a
-- deployment without an extension holds scopes nothing checks, which grants nothing.
--
-- Merges the list into an existing ADMIN row (an operator may have edited it at /app/system/roles,
-- so nothing is removed), and inserts the row when it is missing. An existing row that does not
-- hold system:admin is skipped: an operator took it off, so admins are not meant to hold
-- every scope, and one ROLE_UPDATED row records the skip (data.skipped, data.reason). A row that already holds every
-- scope is not touched or logged, so a re-run changes nothing. SYSTEM_SERVICE is not touched: it
-- keeps [system:admin].
--
-- Changes no answer while api.authzEnforce is bypass: every admin already passes every check
-- through system:admin, which the list keeps.
--
-- Only a row whose scopes are a jsonb array of strings is merged into: the helpers read any
-- other value as no scopes, so merging into it would make it grant. Such a row is left exactly as
-- it is, and one ROLE_UPDATED row records the skip (data.skipped, data.reason; no data.added).
--
-- One ROLE_UPDATED Activity row when the row changes (data.inserted, data.added), authored by the
-- submissions service account.
-- Down: prisma/scripts/down/20261114200000_admin_explicit_scopes.sql (run by hand).

SET lock_timeout = '5s';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "User" WHERE id = '018b9034-d660-7a20-9135-5794c1eb0bfb') THEN
    RAISE EXCEPTION 'scms-auth: the submissions service account row is missing; it authors the audit rows';
  END IF;
END $$;

-- An ADMIN row whose scopes are not a jsonb array of strings: left as it is, and logged
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED',
       jsonb_build_object(
         'role', 'ADMIN', 'system_role', true, 'skipped', true,
         'migration', '20261114200000_admin_explicit_scopes',
         'reason', 'scopes is not a jsonb array of strings')
FROM "SystemRoleScope" r
WHERE r.role = 'ADMIN'
  AND NOT CASE WHEN jsonb_typeof(r.scopes) = 'array'
               THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                                WHERE jsonb_typeof(e) <> 'string')
               ELSE false END;

-- An ADMIN row (an array of strings) without system:admin: left as it is, and logged
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, data)
SELECT gen_random_uuid()::text,
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
       '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED',
       jsonb_build_object(
         'role', 'ADMIN', 'system_role', true, 'skipped', true,
         'migration', '20261114200000_admin_explicit_scopes',
         'reason', 'the ADMIN row does not hold system:admin, so the list is not merged into it')
FROM "SystemRoleScope" r
WHERE r.role = 'ADMIN'
  AND CASE WHEN jsonb_typeof(r.scopes) = 'array'
           THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.scopes) e
                            WHERE jsonb_typeof(e) <> 'string')
           ELSE false END
  AND NOT r.scopes ? 'system:admin';

WITH now_iso AS (
  SELECT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS t
),
wanted AS (
  SELECT '["app:analytics:exclude","app:dashboard:feature","app:editor:feature","app:help:request","app:platform:admin","app:routers:create","app:settings:account:read","app:settings:account:update","app:settings:emails:read","app:settings:emails:update","app:settings:feature","app:settings:linked-accounts:manage","app:settings:linked-accounts:read","app:settings:tokens:manage","app:settings:tokens:read","app:sites:doi:feature","app:sites:feature","app:sites:read","app:sites:request","app:uploads:create","app:users:search","app:works:archive:feature","app:works:checks:feature","app:works:component-extract","app:works:create-draft","app:works:export","app:works:feature","app:works:submit-to-site","app:works:upload","app:works:web-article-preview","ext:compliance:admin","ext:compliance:read","ext:samples:curate","ext:samples:ingest","ext:samples:read","job:create:cli-check","site:analytics:list","site:analytics:read","site:collections:create","site:collections:delete","site:collections:list","site:collections:read","site:collections:update","site:compute:read","site:compute:update","site:create","site:details","site:doi:configure","site:doi:read","site:doi:register","site:domains:create","site:domains:delete","site:domains:list","site:domains:update","site:forms:create","site:forms:delete","site:forms:list","site:forms:read","site:forms:update","site:kinds:create","site:kinds:delete","site:kinds:list","site:kinds:read","site:kinds:update","site:list","site:read","site:service-account:create","site:service-account:delete","site:service-account:list","site:service-account:read","site:service-account:tokens:create","site:service-account:tokens:delete","site:submissions:create","site:submissions:delete","site:submissions:list","site:submissions:publishing","site:submissions:read","site:submissions:update","site:submissions:versions:create","site:tags:create","site:tags:delete","site:tags:list","site:tags:read","site:tags:update","site:update","site:users","site:users:admin","site:users:create","site:users:delete","site:users:list","site:users:update","system:admin","system:analytics:manage","system:analytics:read","system:compute-hubs:manage","system:compute-hubs:read","system:cron:manage","system:cron:read","system:csp-reports:manage","system:csp-reports:read","system:design:read","system:doi:override-lock","system:doi:roles:manage","system:email:test","system:jobs:manage","system:jobs:read","system:migrate:run","system:roles:manage","system:roles:read","system:services:test","system:sites:doi-prefix:manage","system:storage:manage","system:storage:read","system:submissions:manage","system:system-roles:manage","system:users:manage","system:users:read","system:works:users:manage","work:archive","work:checks:dispatch","work:checks:read","work:create","work:delete","work:list","work:read","work:submissions:create","work:submissions:delete","work:submissions:list","work:submissions:read","work:submissions:submit","work:submissions:update","work:submissions:versions:create","work:update","work:users:read","work:users:update"]'::jsonb AS scopes
),
before AS (
  SELECT scopes FROM "SystemRoleScope" WHERE role = 'ADMIN'
),
upserted AS (
  INSERT INTO "SystemRoleScope" (role, date_created, date_modified, scopes)
  SELECT 'ADMIN', n.t, n.t, w.scopes FROM wanted w, now_iso n
  ON CONFLICT (role) DO UPDATE
    SET scopes = (SELECT jsonb_agg(s ORDER BY s)
                  FROM (SELECT DISTINCT jsonb_array_elements_text("SystemRoleScope".scopes || EXCLUDED.scopes) AS s) t),
        date_modified = EXCLUDED.date_modified
    WHERE NOT ("SystemRoleScope".scopes @> EXCLUDED.scopes)
      AND CASE WHEN jsonb_typeof("SystemRoleScope".scopes) = 'array'
               THEN NOT EXISTS (SELECT 1 FROM jsonb_array_elements("SystemRoleScope".scopes) e
                                WHERE jsonb_typeof(e) <> 'string')
               ELSE false END
      AND "SystemRoleScope".scopes ? 'system:admin'
  RETURNING role
)
INSERT INTO "Activity" (id, date_created, date_modified, activity_by_id, activity_type, data)
SELECT gen_random_uuid()::text, n.t, n.t, '018b9034-d660-7a20-9135-5794c1eb0bfb', 'ROLE_UPDATED',
       jsonb_build_object(
         'role', 'ADMIN', 'system_role', true,
         'migration', '20261114200000_admin_explicit_scopes',
         'inserted', NOT EXISTS (SELECT 1 FROM before),
         'added', (SELECT coalesce(jsonb_agg(x ORDER BY x), '[]'::jsonb)
                   FROM jsonb_array_elements_text((SELECT scopes FROM wanted)) x
                   WHERE NOT coalesce((SELECT scopes FROM before), '[]'::jsonb) ? x))
FROM upserted, now_iso n;

-- lock_timeout is session-level: reset it for the migrations that run after this one
RESET lock_timeout;
