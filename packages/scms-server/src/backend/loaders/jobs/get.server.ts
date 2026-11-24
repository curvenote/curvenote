import type { Context } from '@curvenote/scms-core';
import type { JobDTO } from '@curvenote/common';
import { getPrismaClient } from '../../prisma.server.js';
import { error404, coerceToObject } from '@curvenote/scms-core/server';

async function dbGet(id: string) {
  const prisma = await getPrismaClient();
  return prisma.job.findUnique({ where: { id } });
}

export type DBO = Exclude<Awaited<ReturnType<typeof dbGet>>, null>;

/**
 * `results` is returned as stored and nothing is signed: whoever completes a job
 * writes its results, so a preview token minted from them would open whatever submission the
 * writer named. A build's preview link is signed on `/build/:jobId`, for the submission version
 * whose `job_id` is the job.
 */
export function formatJobDTO(ctx: Context, job: DBO): JobDTO {
  const payload = coerceToObject(job.payload);
  const results = coerceToObject(job.results);

  const formatted: JobDTO = {
    id: job.id,
    date_created: job.date_created,
    date_modified: job.date_modified,
    job_type: job.job_type,
    status: job.status,
    // Payload/results should only ever be objects; however, we also coerce
    // to object here so the DTO is guaranteed consistent.
    payload,
    results,
    messages: job.messages,
    links: {
      self: ctx.asApiUrl(`/jobs/${job.id}`),
    },
  };
  return formatted;
}

export default async function (ctx: Context, jobId: string) {
  const dbo = await dbGet(jobId);
  if (!dbo) throw error404();
  return formatJobDTO(ctx, dbo);
}
