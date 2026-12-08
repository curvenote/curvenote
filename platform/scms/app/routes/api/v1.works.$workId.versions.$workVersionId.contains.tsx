import type { Route } from './+types/v1.works.$workId.versions.$workVersionId.contains';
import { z } from 'zod';
import {
  readLimitedJsonBody,
  validate,
  withAPIWorkerContext,
  MAX_FIELD_ITEM_CHARS,
  MAX_CONTAINS_ITEMS,
  countJobActivity,
  registerExtensionJobs,
  requireJobGrant,
  getPrismaClient,
  assertHandshakeBoundToJob,
  mergeWorkContains,
} from '@curvenote/scms-server';
import { error401, error404, error405, httpError, machine } from '@curvenote/scms-core';
import { JobStatus } from '@curvenote/scms-db';
import { extensions } from '../../extensions/server';

/** PATCH body: labels to merge into Work.contains and WorkVersion.contains. */
const MergeContainsPatchBodySchema = z.object({
  contains: z.array(z.string().min(1).max(MAX_FIELD_ITEM_CHARS)).min(1).max(MAX_CONTAINS_ITEMS),
});

export async function loader() {
  throw error405();
}

/**
 * PATCH /v1/works/:workId/versions/:workVersionId/contains
 *
 * Merge labels into Work.contains and WorkVersion.contains (union, deduped).
 * Requires a legacy job handshake whose job is linked to this work version and QUEUED/RUNNING, or
 * a scoped job token holding contains:write on this version.
 */
export async function action(args: Route.ActionArgs) {
  // A scoped job token is a credential here, decided by its work version grant
  const ctx = await withAPIWorkerContext(args, {
    allowJobHandshake: true,
    allowJobToken: true,
    extensionJobs: registerExtensionJobs(extensions),
  });
  if (args.request.method !== 'PATCH') throw error404();

  const byJobToken = ctx.authorized.job;
  if (!ctx.authorized.handshake && !byJobToken) throw error401();
  const handshakeJobId = ctx.$handshakeClaims?.jobId;
  if (!byJobToken && !handshakeJobId) throw error401();

  const { workId, workVersionId } = args.params;
  if (!workId) throw httpError(400, 'workId is required');
  if (!workVersionId) throw httpError(400, 'workVersionId is required');
  // A job token must hold this grant on the URL's version, decided before any lookup (403)
  requireJobGrant(ctx, machine.workVersionContainsWrite, {
    kind: 'work_version',
    id: workVersionId,
  });

  const prisma = await getPrismaClient();

  const workVersion = await prisma.workVersion.findUnique({
    where: { id: workVersionId },
    select: { id: true, work_id: true, contains: true },
  });
  if (!workVersion) throw httpError(404, 'work version not found');
  if (workVersion.work_id !== workId) throw httpError(404, 'work version not found');

  // A legacy handshake: its job must be linked to this version and still QUEUED or RUNNING. A
  // job token's grant already names the version, and its job is active or it did not verify
  if (!byJobToken) {
    const linked = await prisma.linkedJob.findFirst({
      where: { work_version_id: workVersionId, job_id: handshakeJobId! },
      include: { job: { select: { id: true, status: true, job_type: true } } },
    });
    if (!linked) throw httpError(403, 'job not linked to this work version');
    assertHandshakeBoundToJob(ctx, linked.job);
    if (linked.job.status !== JobStatus.QUEUED && linked.job.status !== JobStatus.RUNNING) {
      throw httpError(403, 'job must be QUEUED or RUNNING to update contains');
    }
  }

  // Capped at api.jobsApiLimits.payload.maxBytes.jsonBody (413), whatever the limit mode
  const body = await readLimitedJsonBody(args.request, {
    methods: ['PATCH'],
    group: 'jsonBody',
    config: ctx.$config,
    principal: 'job',
    enforce: true,
  });
  const { contains: incoming } = validate(MergeContainsPatchBodySchema, body);

  const work = await prisma.work.findUnique({
    where: { id: workId },
    select: { id: true, contains: true },
  });
  if (!work) throw httpError(404, 'work not found');

  const versionContains = mergeWorkContains(workVersion.contains, incoming);
  const workContains = mergeWorkContains(work.contains, incoming);
  const dateModified = new Date().toISOString();

  await prisma.$transaction([
    prisma.workVersion.update({
      where: { id: workVersionId },
      data: { contains: versionContains, date_modified: dateModified },
    }),
    prisma.work.update({
      where: { id: workId },
      data: { contains: { set: workContains }, date_modified: dateModified },
    }),
  ]);

  // Reaper activity: a job's own token or handshake keeps its job alive while the reaper is on
  await countJobActivity(ctx);
  return Response.json(
    {
      id: workVersionId,
      work_id: workId,
      contains: versionContains,
      work_contains: workContains,
    },
    { status: 200 },
  );
}
