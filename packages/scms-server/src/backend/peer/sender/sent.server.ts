import { formatDate } from '@curvenote/common';
import { submitBody, type SubmitInput } from '@curvenote/submission-sender';
import { uuidv7 } from 'uuidv7';
import { getPrismaClient } from '../../prisma.server.js';
import { isUniqueViolation } from '../receiver/unique.js';

export async function findSentVersion(submissionVersionId: string, receiverOrigin: string) {
  const prisma = await getPrismaClient();
  const row = await prisma.peerSentVersion.findUnique({
    where: { submission_version_id: submissionVersionId },
  });
  if (row && row.receiver_origin !== receiverOrigin) {
    throw new Error(
      `Submission version ${submissionVersionId} was sent to ${row.receiver_origin}, not ${receiverOrigin}`,
    );
  }
  return row;
}

export async function ensureSentVersion(input: SubmitInput, receiverOrigin: string) {
  const prisma = await getPrismaClient();
  const date = formatDate();
  try {
    const created = await prisma.peerSentVersion.create({
      data: {
        id: uuidv7(),
        submission_id: input.aRef,
        submission_version_id: input.versionId,
        receiver_origin: receiverOrigin,
        version: input.version,
        body: submitBody(input),
        state: 'sending',
        date_created: date,
        date_modified: date,
      },
    });
    return created;
  } catch (error) {
    if (!isUniqueViolation(error)) {
      throw error;
    }
  }
  const found = await findSentVersion(input.versionId, receiverOrigin);
  if (!found) {
    throw new Error(`Submission version ${input.versionId} has no sent version`);
  }
  return found;
}
