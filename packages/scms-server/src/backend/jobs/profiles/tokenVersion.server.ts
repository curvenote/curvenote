/**
 * `Job.token_version`: the verifier's database lookup, and the bump that revokes every
 * job token of a job.
 */
import { getPrismaClient } from '../../prisma.server.js';
import type { JobTokenLookup, JobTokenRow } from '../../machine-tokens/types.js';

/** Prisma: id, job_type, status, token_version, and the owner's account flags. */
export function dbJobTokenLookup(): JobTokenLookup {
  return {
    async find(jobId: string): Promise<JobTokenRow | null> {
      const prisma = await getPrismaClient();
      return prisma.job.findUnique({
        where: { id: jobId },
        select: {
          id: true,
          job_type: true,
          status: true,
          token_version: true,
          invoked_by: { select: { disabled: true, pending: true, ready_for_approval: true } },
        },
      });
    },
  };
}

/** Atomic increment; every token minted at an older version stops verifying. Returns the new version. */
export async function bumpJobTokenVersion(jobId: string): Promise<number> {
  const prisma = await getPrismaClient();
  const row = await prisma.job.update({
    where: { id: jobId },
    data: { token_version: { increment: 1 } },
    select: { token_version: true },
  });
  return row.token_version;
}
