import { getPrismaClient } from '../../../prisma.server.js';
import { paramContainsNulByte } from '../../../db-params.server.js';

export async function dbGetWorkVersion(workId: string, workVersionId: string) {
  if (paramContainsNulByte(workId) || paramContainsNulByte(workVersionId)) return null;
  const prisma = await getPrismaClient();
  const workVersion = await prisma.workVersion.findUnique({
    where: {
      id: workVersionId,
      work_id: workId,
    },
    select: { id: true },
  });
  return workVersion;
}
