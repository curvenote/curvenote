// eslint-disable-next-line import/no-extraneous-dependencies
import { expect } from 'vitest';
import { getPrismaClient } from '@curvenote/scms-server';

/**
 * Checks that a transition queued a job of the given type for the submission version, with the
 * payload the job handler needs. Jobs are queued as Job rows (enqueueAndDispatchJob), so this reads
 * the database rather than intercepting HTTP calls.
 */
export async function verifyJobCall(params: {
  jobType: string;
  siteId: string;
  userId: string;
  submissionVersionId: string;
  cdn: string;
  key: string;
  datePublished?: string;
}) {
  const prisma = await getPrismaClient();
  const jobs = await prisma.job.findMany({
    where: { job_type: params.jobType },
    orderBy: { date_created: 'desc' },
  });
  const job = jobs.find(
    (j) =>
      (j.payload as Record<string, unknown> | null)?.submission_version_id ===
      params.submissionVersionId,
  );
  expect(job, `no ${params.jobType} job for ${params.submissionVersionId}`).toBeDefined();
  expect(job!.payload).toMatchObject({
    site_id: params.siteId,
    user_id: params.userId,
    submission_version_id: params.submissionVersionId,
    cdn: params.cdn,
    key: params.key,
    ...(params.datePublished ? { date_published: params.datePublished } : {}),
  });
}
