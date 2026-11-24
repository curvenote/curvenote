/**
 * The database-backed `DelegationFacts`: what `checkDelegation` needs to know about the
 * resources a profile's details name, read from rows and never from a job's payload or a request.
 */
import { getPrismaClient } from '../../prisma.server.js';
import type { DelegationFacts } from './delegation.js';

/** Every proper ancestor key of an upload prefix, without its trailing '/': 'a/b/' → ['a', 'a/b']. */
function ancestorKeys(keyPrefix: string): string[] {
  const segments = keyPrefix.replace(/\/$/, '').split('/');
  return segments.map((_, i) => segments.slice(0, i + 1).join('/'));
}

/**
 * Reads: a work version's `work_id`; a submission's `site_id` and `work_id`; a check run's work
 * through its work version; and the works whose versions keep files on `cdn` under `keyPrefix`
 * (the version's `cdn_key/` lies under the prefix) or whose files the prefix lies under.
 *
 * With `bucketOf` (the deployment's `knownBucketFromCDN`), "on `cdn`" means in the bucket `cdn`
 * serves, whatever the version's `cdn` spelling (a trailing slash, another CDN host of the same
 * bucket); a `cdn` no bucket serves matches only itself, exactly. Without it, the exact string.
 */
export function dbDelegationFacts(
  opts: { bucketOf?: (cdn: string) => string | null | undefined } = {},
): DelegationFacts {
  const sameStore = (rowCdn: string | null, cdn: string): boolean => {
    if (typeof rowCdn !== 'string' || rowCdn === '') return false;
    const bucket = opts.bucketOf?.(cdn);
    if (bucket) return opts.bucketOf!(rowCdn) === bucket;
    return rowCdn === cdn;
  };
  return {
    async workOfWorkVersion(workVersionId) {
      const prisma = await getPrismaClient();
      const row = await prisma.workVersion.findUnique({
        where: { id: workVersionId },
        select: { work_id: true },
      });
      return row?.work_id ?? null;
    },

    async submission(submissionId) {
      const prisma = await getPrismaClient();
      const row = await prisma.submission.findUnique({
        where: { id: submissionId },
        select: { site_id: true, work_id: true },
      });
      return row ? { siteId: row.site_id, workId: row.work_id ?? null } : null;
    },

    async workOfCheckRun(runId) {
      const prisma = await getPrismaClient();
      const row = await prisma.checkServiceRun.findUnique({
        where: { id: runId },
        select: { work_version: { select: { work_id: true } } },
      });
      return row?.work_version?.work_id ?? null;
    },

    async worksUnderUploadPrefix(cdn, keyPrefix) {
      const prisma = await getPrismaClient();
      const rows = await prisma.workVersion.findMany({
        where: {
          // By bucket below; the key is a UUID, so the rows are few
          ...(opts.bucketOf ? {} : { cdn }),
          OR: [
            { cdn_key: { startsWith: keyPrefix } },
            { cdn_key: { in: ancestorKeys(keyPrefix) } },
          ],
        },
        select: { work_id: true, cdn: true, cdn_key: true },
      });
      // The query may match more than it should (LIKE wildcards in a key): the exact rule is here
      const works = rows
        .filter(
          (row) => sameStore(row.cdn, cdn) && typeof row.cdn_key === 'string' && row.cdn_key !== '',
        )
        .filter((row) => {
          const area = `${row.cdn_key}/`;
          return area.startsWith(keyPrefix) || keyPrefix.startsWith(area);
        })
        .map((row) => row.work_id);
      return [...new Set(works)];
    },
  };
}
