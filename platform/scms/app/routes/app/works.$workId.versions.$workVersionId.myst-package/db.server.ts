import { getPrismaClient } from '@curvenote/scms-server';

export async function dbGetWorkVersionCdn(workId: string, workVersionId: string) {
  const prisma = await getPrismaClient();
  return prisma.workVersion.findFirst({
    where: { id: workVersionId, work_id: workId },
    select: { cdn: true, cdn_key: true, contains: true },
  });
}
