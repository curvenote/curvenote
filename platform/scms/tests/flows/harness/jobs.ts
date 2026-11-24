/** Job and work rows as the database holds them, for a flow's assertions. */
import { getLowLevelPrismaClient, type JobStatus } from '@curvenote/scms-db';

const prisma = await getLowLevelPrismaClient();

export async function jobRow(jobId: string) {
  return prisma.job.findUniqueOrThrow({ where: { id: jobId } });
}

export async function jobStatus(jobId: string): Promise<JobStatus> {
  return (await jobRow(jobId)).status;
}

export async function workVersionRow(workVersionId: string) {
  return prisma.workVersion.findUniqueOrThrow({ where: { id: workVersionId } });
}

/** Polls `read` until `done` holds, or fails after the deadline (no sleeps for correctness). */
export async function eventually<T>(
  read: () => Promise<T>,
  done: (value: T) => boolean,
  opts: { timeoutMs?: number; what?: string } = {},
): Promise<T> {
  const deadline = Date.now() + (opts.timeoutMs ?? 20_000);
  let value = await read();
  while (!done(value)) {
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for ${opts.what ?? 'a condition'}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
    value = await read();
  }
  return value;
}

/** The unverified claims and header of a JWT. */
export function decodeJwt(token: string): {
  header: Record<string, any>;
  claims: Record<string, any>;
} {
  const [header, claims] = token
    .split('.')
    .slice(0, 2)
    .map((part) => {
      return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    });
  return { header, claims };
}
