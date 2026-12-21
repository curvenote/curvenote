import type { AuthorizationDetail, Context, JobTokenClaims } from '@curvenote/scms-core';
import {
  coerceToObject,
  error401,
  error403,
  httpError,
  machine,
  work,
} from '@curvenote/scms-core/server';
import type { JobPrincipal } from '../authz/types.js';
import { JobStatus } from '@curvenote/scms-db';
import { getPrismaClient } from '../prisma.server.js';
import { assertHandshakeBoundToJob } from '../handshake-guard.server.js';
import { userForScopeRules, userHasWorkScope } from '../scopes.helpers.server.js';
import { dbGetUserWorkRoles } from '../loaders/works/get.server.js';
import { CLI_TRACKED_JOB_TYPES } from '../jobs/enqueue/enqueueAndDispatchJob.server.js';
import { KnownBuckets } from '../storage/constants.server.js';
import type { StorageBackend } from '../storage/backend.server.js';
import { knownBucketLookup } from '../storage/backend.server.js';
import type { UserDBO } from '../db.types.js';
import { isInactiveAccount } from '../inactiveAccount.server.js';
import { cdnKeyPath, isPlainName, isUuid, legacyCdnKeyProblem } from '../cdnKeys.js';

/** The buckets a commit may copy into: the ones the deployment serves through a CDN. */
const COMMIT_BUCKETS: ReadonlySet<string> = new Set([
  KnownBuckets.cdn,
  KnownBuckets.pub,
  KnownBuckets.prv,
  KnownBuckets.tmp,
]);

type BucketLookup = Pick<StorageBackend, 'knownBucketFromCDN'>;

/** The bucket `cdn` serves when it is one of the deployment's CDN buckets; 400 otherwise. */
export function commitBucketFor(backend: BucketLookup, cdn: string): string {
  const bucket = backend.knownBucketFromCDN(cdn);
  if (!bucket || !COMMIT_BUCKETS.has(bucket)) throw httpError(400, 'Unknown cdn');
  return bucket;
}

/**
 * Throws unless ctx may commit staged files into `cdnKey` on `cdn`.
 *
 * - `cdn` must name one of the deployment's CDN buckets (400 otherwise).
 * - A job handshake writes only the key of a work version its job is linked to (`LinkedJob`; for
 *   a job type the server creates, also `payload.work_version_id`), in that version's bucket, while
 *   the job is QUEUED or RUNNING, and only when no other work and no router uses that key. Its `jobId` and `aud` must match the job
 *   (`assertHandshakeBoundToJob`). It never falls through to the user rules: under `off` and `log`
 *   its user is the service account.
 * - A scoped job token writes only a key its upload commit grant lies under, that one
 *   work alone uses (`assertJobTokenMayCommit`). It never falls through to the user rules either.
 * - A user writes a key that work versions use only with `work:update` on every work that uses it,
 *   and only into the bucket of those versions' `cdn`; a router's key only as the user who created
 *   the router, into its bucket. A key nothing uses yet is open to any signed-in user: the CLI
 *   stages, gets a fresh key and commits before it creates the work or router.
 */
export async function assertCanCommitToCdnKey(
  ctx: Context,
  backend: BucketLookup,
  cdn: string,
  cdnKey: string,
): Promise<void> {
  const bucket = commitBucketFor(backend, cdn);
  const sameBucket = (other: string | null | undefined) =>
    !!other && backend.knownBucketFromCDN(other) === bucket;

  const prisma = await getPrismaClient();

  if (ctx.authorized.job) {
    await assertJobTokenMayCommit(ctx, bucket, sameBucket, cdnKey);
    return;
  }

  if (ctx.authorized.handshake) {
    const jobId = (ctx.claims.handshake as { jobId?: unknown } | undefined)?.jobId;
    if (typeof jobId !== 'string' || jobId.length === 0) throw error403();
    const job = await prisma.job.findUnique({
      where: { id: jobId },
      select: { id: true, job_type: true, status: true, payload: true },
    });
    if (!job) throw error403('Job not found');
    assertHandshakeBoundToJob(ctx, job);
    if (job.status !== JobStatus.QUEUED && job.status !== JobStatus.RUNNING) {
      throw error403('Job must be QUEUED or RUNNING to commit uploads');
    }
    const links = await prisma.linkedJob.findMany({
      where: { job_id: job.id },
      select: { work_version_id: true },
    });
    const versionIds = new Set(links.map((l) => l.work_version_id));
    // A user writes the payload of a job type they create over HTTP
    const { work_version_id } = coerceToObject(job.payload);
    if (
      !CLI_TRACKED_JOB_TYPES.has(job.job_type) &&
      typeof work_version_id === 'string' &&
      work_version_id.length > 0
    ) {
      versionIds.add(work_version_id);
    }
    if (versionIds.size === 0) throw error403('Job is not linked to a work version');
    const versions = await prisma.workVersion.findMany({
      where: { id: { in: [...versionIds] } },
      select: { work_id: true, cdn: true, cdn_key: true },
    });
    const linked = versions.find((v) => v.cdn_key === cdnKey && sameBucket(v.cdn));
    if (!linked) throw error403('Job may not commit to this cdnKey');
    // The job writes the key only when its linked version's work alone uses it, and no router does
    const [users, routers] = await Promise.all([
      prisma.workVersion.findMany({ where: { cdn_key: cdnKey }, select: { work_id: true } }),
      prisma.dnsRouter.findMany({ where: { cdn_key: cdnKey }, select: { id: true } }),
    ]);
    if (routers.length > 0 || users.some((v) => v.work_id !== linked.work_id)) {
      throw error403('Job may not commit to a cdnKey another work or a router uses');
    }
    return;
  }

  // A context that carries a job principal never reaches the user rules (403)
  const user = userForScopeRules(ctx);
  if (!user || isInactiveAccount(user)) throw error401();
  await assertUserMayUseCdnKey(user, cdnKey, sameBucket);
}

/**
 * The job token rule of `assertCanCommitToCdnKey`. The token commits into `cdnKey` only
 * when:
 *
 * - one of its `machine:uploads:commit` grants is in this bucket and lies under `<cdnKey>/` (the
 *   route then checks every destination against the grants themselves);
 * - work versions already use the key (a job never writes a fresh key), all in this bucket, all of
 *   one work, and no router uses it;
 * - when the token names work versions (a `work_version` detail), one of them is a version using
 *   the key.
 *
 * Bare 403 otherwise. Never falls through to the user rules: the context has no user, and the
 * invoker's roles decide nothing here.
 */
async function assertJobTokenMayCommit(
  ctx: Context,
  bucket: string,
  sameBucket: (cdn: string | null | undefined) => boolean,
  cdnKey: string,
): Promise<void> {
  const principal = (ctx as { $jobPrincipal?: JobPrincipal }).$jobPrincipal;
  if (!principal) throw error403();
  const folder = `${cdnKey}/`;
  const granted = principal.grants.some(
    (grant) =>
      grant.scope === machine.uploadsCommit &&
      grant.resource.kind === 'upload' &&
      sameBucket(grant.resource.cdn) &&
      grant.resource.keyPrefix.startsWith(folder),
  );
  if (!granted || !bucket) throw error403();

  const prisma = await getPrismaClient();
  const [versions, routers] = await Promise.all([
    prisma.workVersion.findMany({
      where: { cdn_key: cdnKey },
      select: { id: true, work_id: true, cdn: true },
    }),
    prisma.dnsRouter.findMany({ where: { cdn_key: cdnKey }, select: { id: true } }),
  ]);
  if (versions.length === 0 || routers.length > 0) throw error403();
  if (!versions.every((v) => sameBucket(v.cdn))) throw error403();
  if (new Set(versions.map((v) => v.work_id)).size !== 1) throw error403();

  const namedVersions = jobTokenDetails(ctx)
    .filter((detail) => detail.type === 'work_version')
    .map((detail) => detail.id);
  if (namedVersions.length > 0 && !versions.some((v) => namedVersions.includes(v.id))) {
    throw error403();
  }
}

/** The authorization details of a context's job token ([] when none). */
function jobTokenDetails(ctx: Context): AuthorizationDetail[] {
  return (ctx.claims.job as JobTokenClaims | undefined)?.authorization_details ?? [];
}

/**
 * The user rule of `assertCanCommitToCdnKey`: throws 403 unless `user` may update every work whose
 * versions use `cdnKey` and created every router that uses it. With `sameBucket`, those versions'
 * and routers' `cdn` must also be the bucket being written. A key nothing uses is open.
 */
export async function assertUserMayUseCdnKey(
  user: { id: string; system_role: UserDBO['system_role'] | null; system_scopes?: unknown },
  cdnKey: string,
  sameBucket?: (cdn: string | null | undefined) => boolean,
): Promise<void> {
  const prisma = await getPrismaClient();
  const [versions, routers] = await Promise.all([
    prisma.workVersion.findMany({
      where: { cdn_key: cdnKey },
      select: { work_id: true, cdn: true },
    }),
    prisma.dnsRouter.findMany({
      where: { cdn_key: cdnKey },
      select: { created_by_id: true, cdn: true },
    }),
  ]);

  if (sameBucket) {
    for (const version of versions) {
      if (!sameBucket(version.cdn)) throw error403('cdn does not match this cdnKey');
    }
  }
  for (const workId of new Set(versions.map((v) => v.work_id))) {
    const work_roles = await dbGetUserWorkRoles(user.id, workId);
    if (!userHasWorkScope({ ...(user as UserDBO), work_roles }, work.id.update, workId)) {
      throw error403('You do not have permission to write to this cdnKey');
    }
  }
  for (const router of routers) {
    if (router.created_by_id !== user.id || (sameBucket && !sameBucket(router.cdn))) {
      throw error403('You do not have permission to write to this cdnKey');
    }
  }
}

type Overlap = 'same' | 'under' | 'over';

/** How the key `other` relates to the folder path `path` (`cdnKeyPath`), by whole folders. */
function overlapOf(path: string, other: string | null): Overlap | undefined {
  if (other == null) return undefined;
  const otherPath = cdnKeyPath(other);
  if (otherPath === path) return 'same';
  if (path.startsWith(`${otherPath}/`)) return 'under';
  if (otherPath.startsWith(`${path}/`)) return 'over';
  return undefined;
}

/**
 * Throws unless `user` may attach the legacy (non-UUID) key `cdnKey` to a new version of `workId`
 * (a new work when undefined), as the ETL register endpoint does with the pipeline's article
 * folders.
 *
 * - 400 unless the key has a legacy key's shape (`legacyCdnKeyProblem`): two or more plain folders,
 *   the first not a UUID, `sub` or `static`.
 * - Keys are compared by folder (`cdnKeyPath`: dots as slashes, any case), as the CDN, private
 *   signing and storage listing read them. 403 when an existing key overlaps it and:
 *   - a work version uses the same key, or a key it sits under, and the user may not update that
 *     work (`work:update`): signing the key, or publishing it, would reach that work's files. The
 *     ETL pipeline registers an article's updated versions under the article's own key
 *     (`<article>/_updated_versions/<time>`), and those are the user's own works;
 *   - a work version under it belongs to any other work than `workId`, or one the user may not
 *     update: the key would be a prefix of that work's folder;
 *   - a router uses it, or a key it sits under or that sits under it, unless the router's key is
 *     the same and the user created it.
 */
export async function assertUserMayAttachLegacyCdnKey(
  user: { id: string; system_role: UserDBO['system_role'] | null; system_scopes?: unknown },
  cdnKey: string,
  workId: string | undefined,
): Promise<void> {
  const problem = legacyCdnKeyProblem(cdnKey);
  if (problem) throw httpError(400, `Invalid cdn_key: ${problem}`);
  const path = cdnKeyPath(cdnKey);
  const folder = `${path}/`;

  const prisma = await getPrismaClient();
  // Every key whose folder is this one, under it, or above it. Postgres normalises the stored key
  // as `cdnKeyPath` does; the rule below decides from the rows it returns.
  const [versions, routers] = await Promise.all([
    prisma.$queryRaw<{ work_id: string; cdn_key: string | null }[]>`
      SELECT "work_id", "cdn_key" FROM "WorkVersion"
      WHERE "cdn_key" IS NOT NULL
        AND (starts_with(trim(both '/' from lower(replace("cdn_key", '.', '/'))) || '/', ${folder}::text)
          OR starts_with(${folder}::text, trim(both '/' from lower(replace("cdn_key", '.', '/'))) || '/'))`,
    prisma.$queryRaw<{ created_by_id: string; cdn_key: string | null }[]>`
      SELECT "created_by_id", "cdn_key" FROM "DnsRouter"
      WHERE starts_with(trim(both '/' from lower(replace("cdn_key", '.', '/'))) || '/', ${folder}::text)
        OR starts_with(${folder}::text, trim(both '/' from lower(replace("cdn_key", '.', '/'))) || '/')`,
  ]);

  const refuse = () => error403('This cdn_key overlaps a key you may not write to');
  for (const router of routers) {
    const overlap = overlapOf(path, router.cdn_key);
    if (!overlap) continue;
    if (overlap !== 'same' || router.created_by_id !== user.id) throw refuse();
  }
  const works = new Set<string>();
  for (const version of versions) {
    const overlap = overlapOf(path, version.cdn_key);
    if (!overlap) continue;
    if (overlap === 'over' && version.work_id !== workId) throw refuse();
    works.add(version.work_id);
  }
  for (const id of works) {
    const work_roles = await dbGetUserWorkRoles(user.id, id);
    if (!userHasWorkScope({ ...(user as UserDBO), work_roles }, work.id.update, id)) {
      throw refuse();
    }
  }
}

/**
 * Throws unless ctx may attach `cdnKey` on `cdn` to a work version or router it creates from a
 * request: the key must be a lower-case UUID (400) and the caller must be able to commit to it in
 * that bucket (`assertCanCommitToCdnKey`: a known CDN bucket, a fresh key, `work:update` on every
 * work using it, the creator of every router using it).
 */
export async function assertCanAttachCdnKey(
  ctx: Context,
  cdn: string,
  cdnKey: string,
): Promise<void> {
  if (!isUuid(cdnKey)) throw httpError(400, 'cdn_key must be a UUID');
  // An upper-case copy of a UUID would be a separate key to these checks: callers attach the key
  // lower-cased
  if (cdnKey !== cdnKey.toLowerCase()) throw httpError(400, 'cdn_key must be lower-case');
  await assertCanCommitToCdnKey(
    ctx,
    knownBucketLookup(ctx.$config.api.knownBucketInfoMap),
    cdn,
    cdnKey,
  );
}

/** A staged object is `<user id>/<md5>` in the hashstore, so `md5` must be a hex digest. */
export function isHexMd5(md5: unknown): md5 is string {
  return typeof md5 === 'string' && /^[a-f0-9]{32}$/i.test(md5);
}

/**
 * `path` itself when it names a file under `<prefix>/` that `commitDestination` accepts (the
 * browser upload sends the full storage path: `<cdn_key>/<slot>/<name>`, or
 * `static/site/<site name>/<md5>/<name>` for the site website upload). Throws 400 otherwise.
 */
export function destinationUnder(prefix: string, path: string): string {
  if (!path.startsWith(`${prefix}/`)) {
    throw httpError(400, `Invalid upload path: ${JSON.stringify(path)}`);
  }
  return commitDestination(prefix, path);
}

/**
 * `<cdnKey>/<path>` for a committed file, where `path` may start with `cdnKey/` or `/cdnKey/`.
 * Throws 400 unless every segment of the rest is a plain name: not empty, `.` or `..` (also
 * percent-encoded), with no `\`, encoded `/` or control character, so a file stays under its key
 * whatever the storage provider or the CDN does with the name. A `%` that starts no escape is part
 * of the name.
 */
export function commitDestination(cdnKey: string, path: string): string {
  let rest = path.startsWith('/') ? path.slice(1) : path;
  if (rest.startsWith(`${cdnKey}/`)) rest = rest.slice(cdnKey.length + 1);
  const refuse = () => httpError(400, `Invalid upload path: ${JSON.stringify(path)}`);
  if (!rest.split('/').every((segment) => isPlainName(segment))) throw refuse();
  return `${cdnKey}/${rest}`;
}
