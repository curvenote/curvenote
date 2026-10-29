import {
  getPrismaClient,
  StorageBackend,
  KnownBuckets,
  Folder,
  sites,
} from '@curvenote/scms-server';
import type { SecureContext } from '@curvenote/scms-server';
import type { Prisma, WorkVersion } from '@curvenote/scms-db';
import type { CheckServiceRunRow } from './checkServiceRun.shared';
import { isCheckServiceRunSupersededByRetry } from './checkServiceRun.shared';
import { isWebConversionPayload } from './webConversion.shared';

/**
 * Safe linked-job fields for the work details loader (sent to the browser).
 * Never includes raw payload / results / messages.
 */
export type LinkedJobWithStatus = {
  id: string;
  status: string;
  job_type: string;
  date_created: string;
  date_modified: string;
  /** Derived server-side from payload.target === 'web' (any web conversion_type). */
  isWebConversion?: boolean;
  /** Sanitized error for failed/cancelled web conversion jobs only. */
  webError?: string;
};

export type { CheckServiceRunRow } from './checkServiceRun.shared';
export { isCheckServiceRunSupersededByRetry } from './checkServiceRun.shared';

export function filterVisibleCheckServiceRuns(runs: CheckServiceRunRow[]): CheckServiceRunRow[] {
  return runs.filter((run) => !isCheckServiceRunSupersededByRetry(run));
}

function payloadRecord(payload: unknown): Record<string, unknown> | null {
  if (payload == null || typeof payload !== 'object' || Array.isArray(payload)) return null;
  return payload as Record<string, unknown>;
}

/** Best-effort public error string from a failed/cancelled converter job (server-only). */
function sanitizeWebConversionError(job: {
  status: string;
  messages: unknown;
  results: unknown;
}): string | undefined {
  const messages = Array.isArray(job.messages) ? job.messages : [];
  const lastMessage =
    messages.length > 0 ? String(messages[messages.length - 1]).trim() : undefined;
  if (lastMessage) return lastMessage;

  const results = payloadRecord(job.results);
  const fromResults = results?.error;
  if (typeof fromResults === 'string' && fromResults.trim()) return fromResults.trim();

  if (job.status === 'CANCELLED') return 'Web conversion was cancelled.';
  if (job.status === 'FAILED') return 'Web conversion failed.';
  return undefined;
}

function toLinkedJobClient(job: {
  id: string;
  status: string;
  job_type: string;
  payload: unknown;
  messages: unknown;
  results: unknown;
  date_created: string | Date;
  date_modified: string | Date;
}): LinkedJobWithStatus {
  const payload = payloadRecord(job.payload);
  const isWebConversion = job.job_type === 'CONVERTER_TASK' && isWebConversionPayload(payload);
  const base: LinkedJobWithStatus = {
    id: job.id,
    status: job.status,
    job_type: job.job_type,
    date_created: String(job.date_created),
    date_modified: String(job.date_modified),
  };
  if (!isWebConversion) return base;

  const failed = job.status === 'FAILED' || job.status === 'CANCELLED';
  return {
    ...base,
    isWebConversion: true,
    ...(failed ? { webError: sanitizeWebConversionError(job) } : {}),
  };
}

/** Check service runs grouped by work_version_id (for work details timeline). */
export async function dbGetCheckServiceRunsByWorkVersionIds(
  workVersionIds: string[],
): Promise<Record<string, CheckServiceRunRow[]>> {
  if (workVersionIds.length === 0) return {};
  const prisma = await getPrismaClient();
  const rows = await prisma.checkServiceRun.findMany({
    where: { work_version_id: { in: workVersionIds } },
    orderBy: { date_created: 'desc' },
    select: {
      id: true,
      kind: true,
      date_created: true,
      date_modified: true,
      data: true,
      status: true,
      work_version_id: true,
      created_by_id: true,
      retried: true,
      successor_id: true,
    },
  });
  const map: Record<string, CheckServiceRunRow[]> = {};
  for (const row of rows) {
    const run: CheckServiceRunRow = {
      id: row.id,
      work_version_id: row.work_version_id,
      kind: row.kind,
      date_created: row.date_created,
      date_modified: row.date_modified,
      data: row.data,
      status: row.status,
      created_by_id: row.created_by_id,
      retried: row.retried,
      successor_id: row.successor_id,
    };
    if (isCheckServiceRunSupersededByRetry(run)) continue;
    const list = map[row.work_version_id] ?? [];
    list.push(run);
    map[row.work_version_id] = list;
  }
  return map;
}

/**
 * Linked jobs for work versions. Payload/results/messages are read server-side only
 * to derive `isWebConversion` / `webError`; they are not sent to the client.
 * Converter jobs are linked at enqueue, so QUEUED jobs appear without a JSONB scan.
 */
export async function dbGetLinkedJobsByWorkVersionIds(
  workVersionIds: string[],
): Promise<Record<string, LinkedJobWithStatus[]>> {
  if (workVersionIds.length === 0) return {};
  const prisma = await getPrismaClient();
  const rows = await prisma.linkedJob.findMany({
    where: { work_version_id: { in: workVersionIds } },
    include: {
      job: {
        select: {
          id: true,
          status: true,
          job_type: true,
          payload: true,
          messages: true,
          results: true,
          date_created: true,
          date_modified: true,
        },
      },
    },
  });
  const map: Record<string, LinkedJobWithStatus[]> = {};
  const seenJobIds = new Set<string>();

  for (const row of rows) {
    if (seenJobIds.has(row.job.id)) continue;
    seenJobIds.add(row.job.id);
    const list = map[row.work_version_id] ?? [];
    list.push(toLinkedJobClient(row.job));
    map[row.work_version_id] = list;
  }

  return map;
}

/** Get the work creator/owner display name (Work.created_by). Used for timeline "Version created by". */
export async function dbGetWorkOwnerName(workId: string): Promise<string | null> {
  const prisma = await getPrismaClient();
  const work = await prisma.work.findUnique({
    where: { id: workId },
    select: { created_by: { select: { display_name: true } } },
  });
  return work?.created_by?.display_name ?? null;
}

export async function dbGetSubmitToSites() {
  const prisma = await getPrismaClient();
  return prisma.site.findMany({
    orderBy: [{ external: 'desc' }, { title: 'asc' }, { name: 'asc' }],
    select: {
      id: true,
      name: true,
      title: true,
      description: true,
      metadata: true,
      external: true,
      private: true,
      restricted: true,
      submissionKinds: { select: { id: true } },
      collections: {
        orderBy: sites.submissions.drafts.categorizeCollectionOrder,
        select: {
          id: true,
          open: true,
          kindsInCollection: { select: { kind: { select: { id: true } } } },
        },
      },
    },
  });
}

/** Batch-fetch metadata JSON for work versions (separate from the submission graph query). */
export async function dbAttachMetadataToWorkVersions<T extends { id: string }>(
  versions: T[],
): Promise<(T & { metadata: Prisma.JsonValue | null })[]> {
  if (versions.length === 0) return [];
  const prisma = await getPrismaClient();
  const rows = await prisma.workVersion.findMany({
    where: { id: { in: versions.map((v) => v.id) } },
    select: { id: true, metadata: true },
  });
  const metadataById = new Map(rows.map((row) => [row.id, row.metadata]));
  return versions.map((version) => ({
    ...version,
    metadata: metadataById.get(version.id) ?? null,
  }));
}

/** Latest work version row — used by actions that only need the head version (+ metadata). */
export async function dbGetLatestWorkVersionForWork(workId: string) {
  const prisma = await getPrismaClient();
  return prisma.workVersion.findFirst({
    where: { work_id: workId },
    orderBy: { date_created: 'desc' },
    select: {
      id: true,
      draft: true,
      title: true,
      date_created: true,
      date_modified: true,
      metadata: true,
    },
  });
}

const workDetailsSubmissionVersionSelect = {
  id: true,
  submission_id: true,
  date_created: true,
  date_modified: true,
  date_published: true,
  status: true,
  transition: true,
  job_id: true,
  tags: true,
  submitted_by: { select: { id: true, display_name: true } },
  submission: {
    include: {
      collection: true,
      site: true,
    },
  },
} satisfies Prisma.SubmissionVersionSelect;

/** Slim work version row returned by dbGetWorkVersionsWithSubmissionVersions. */
export type WorkVersionWithSubmissionVersions = Prisma.WorkVersionGetPayload<{
  select: {
    id: true;
    work_id: true;
    cdn: true;
    cdn_key: true;
    thumbnail: true;
    title: true;
    description: true;
    authors: true;
    tags: true;
    doi: true;
    canonical: true;
    date_created: true;
    date: true;
    draft: true;
    occ: true;
    date_modified: true;
    author_details: true;
    contains: true;
    submissionVersions: {
      select: typeof workDetailsSubmissionVersionSelect;
    };
  };
}>;

export async function dbGetWorkVersionsWithSubmissionVersions(
  workId: string,
): Promise<WorkVersionWithSubmissionVersions[]> {
  const prisma = await getPrismaClient();
  const workVersions = await prisma.workVersion.findMany({
    where: { work_id: workId },
    orderBy: {
      date_created: 'desc',
    },
    select: {
      id: true,
      work_id: true,
      cdn: true,
      cdn_key: true,
      thumbnail: true,
      title: true,
      description: true,
      authors: true,
      tags: true,
      doi: true,
      canonical: true,
      date_created: true,
      date: true,
      draft: true,
      occ: true,
      date_modified: true,
      author_details: true,
      contains: true,
      submissionVersions: {
        select: workDetailsSubmissionVersionSelect,
        orderBy: {
          date_created: 'desc',
        },
      },
    },
  });
  return workVersions;
}

export async function dbGetSubmission(submissionId: string) {
  const prisma = await getPrismaClient();
  const work = await prisma.submission.findFirst({
    where: { id: submissionId },
    include: {
      site: true,
      collection: true,
      versions: true,
    },
  });
  return work;
}

export async function dbGetSubmissions(submissionIds: string[]) {
  const prisma = await getPrismaClient();
  const submissions = await prisma.submission.findMany({
    where: {
      id: {
        in: submissionIds,
      },
    },
    include: {
      site: true,
      collection: true,
      versions: true,
    },
  });
  return submissions;
}

/** Activity row for work timeline: id, dates, type, who, and which work version. */
export type WorkActivityRow = {
  id: string;
  date_created: string;
  date_modified: string;
  activity_type: string;
  activity_by: { id: string; display_name: string | null };
  work_version_id: string | null;
  submission?: { site: { name: string; title: string | null } };
  /** Optional payload (e.g. CHECK_STARTED uses data.check.kind for which check). */
  data?: Record<string, unknown> | null;
  transition?: Record<string, unknown> | null;
};

/** Activities for a work (filtered to this work). Group by work_version_id in the UI. */
export async function dbGetWorkActivities(workId: string): Promise<WorkActivityRow[]> {
  const prisma = await getPrismaClient();
  const rows = await prisma.activity.findMany({
    where: { work_id: workId },
    orderBy: { date_created: 'desc' },
    include: {
      activity_by: { select: { id: true, display_name: true } },
      work_version: { select: { id: true } },
      submission: { select: { site: { select: { name: true, title: true } } } },
    },
  });
  return rows.map((a) => ({
    id: a.id,
    date_created: a.date_created,
    date_modified: a.date_modified,
    activity_type: a.activity_type,
    activity_by: a.activity_by,
    work_version_id: a.work_version_id,
    submission: a.submission
      ? { site: a.submission.site as { name: string; title: string | null } }
      : undefined,
    data: a.data != null ? (a.data as Record<string, unknown>) : undefined,
    transition: a.transition != null ? (a.transition as Record<string, unknown>) : undefined,
  }));
}

/**
 * Delete storage files for a single work version (used when deleting a draft version).
 */
async function deleteWorkVersionStorage(
  ctx: SecureContext,
  version: Pick<WorkVersion, 'id' | 'cdn' | 'cdn_key'>,
) {
  if (!version.cdn || !version.cdn_key) return;
  const backend = new StorageBackend(ctx, [KnownBuckets.prv, KnownBuckets.pub, KnownBuckets.tmp]);
  const bucket = backend.knownBucketFromCDN(version.cdn);
  const folder = new Folder(backend, version.cdn_key, bucket);
  const exists = await folder.exists();
  if (exists) await folder.delete();
}

/**
 * Delete the latest work version on a work if it is a draft with no submission versions.
 * Used from work details "Upload New Version" resume dialog when user deletes the in-progress draft.
 */
export async function dbDeleteDraftVersionOnWork(
  ctx: SecureContext,
  workId: string,
): Promise<{ deleted: boolean; error?: string }> {
  const prisma = await getPrismaClient();
  const versions = await prisma.workVersion.findMany({
    where: { work_id: workId },
    orderBy: { date_created: 'desc' },
    select: {
      id: true,
      draft: true,
      cdn: true,
      cdn_key: true,
      submissionVersions: { select: { id: true }, take: 1 },
    },
    take: 1,
  });
  const latest = versions[0];
  if (!latest || !latest.draft || latest.submissionVersions.length > 0) {
    return {
      deleted: false,
      error: latest
        ? latest.submissionVersions.length > 0
          ? 'Cannot delete a version that has submissions'
          : 'Latest version is not a draft'
        : 'No versions found',
    };
  }
  await prisma.workVersion.delete({ where: { id: latest.id }, select: { id: true } });
  await deleteWorkVersionStorage(ctx, latest);
  return { deleted: true };
}
