import { LIVE_DOI_REGISTRATION_STATUSES } from '@curvenote/scms-core';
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
