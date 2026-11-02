import { LIVE_DOI_REGISTRATION_STATUSES } from '@curvenote/scms-core/server';
import { getPrismaClient } from '../../../prisma.server.js';

export async function dbGetSubmissionVersionLiveDoi(
  submissionVersionId: string,
): Promise<string | null> {
  const prisma = await getPrismaClient();
  const found = await prisma.doiRegistration.findFirst({
    where: {
      status: { in: [...LIVE_DOI_REGISTRATION_STATUSES] },
      submission: { versions: { some: { id: submissionVersionId } } },
    },
    select: { doi: true },
  });
  return found?.doi ?? null;
}

export async function dbGetSubmissionVersionStatuses(submissionVersionId: string) {
  const prisma = await getPrismaClient();
  return prisma.submissionVersion.findMany({
    where: { submission: { versions: { some: { id: submissionVersionId } } } },
    select: { id: true, status: true, transition: true },
  });
}
