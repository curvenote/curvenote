import { formatDate } from '@curvenote/common';
import type { Prisma } from '@curvenote/scms-db';
import {
  REVISE_TRANSITION,
  type ReceivedSubmission,
  type ReceivedVersion,
} from '@curvenote/submission-receiver';
import { uuidv7 } from 'uuidv7';
import { safeSubmissionVersionJsonUpdate } from '../../occ.server.js';
import { getPrismaClient } from '../../prisma.server.js';
import { applyPeerStatus } from '../status.server.js';
import { withReceivedBody } from './body.js';
import { latestReceivedVersion } from './latest.server.js';
import { createReceivedRecords, type ReceivingSite } from './records.server.js';
import { isUniqueViolation, uniqueConstraintOf } from './unique.js';

type Head = Omit<ReceivedSubmission, 'versions'>;

type NewVersion = { site: ReceivingSite; head: Head; version: ReceivedVersion };

class RefusedVersion extends Error {}

const EXPECTED_CONFLICTS = new Set([
  'PeerReceivedSubmission_peer_origin_a_ref_key',
  'PeerReceivedVersion_idempotency_key_key',
  'PeerReceivedVersion_received_submission_id_version_key',
]);

function reportUnexpectedConflict(error: unknown) {
  const constraint = uniqueConstraintOf(error);
  if (constraint && EXPECTED_CONFLICTS.has(constraint)) {
    return;
  }
  console.error(`A received version hit an unexpected unique constraint: ${constraint}`, error);
}

async function supersedeLatest(
  tx: Prisma.TransactionClient,
  { site, bId }: { site: ReceivingSite; bId: string },
) {
  const latest = await latestReceivedVersion(bId, tx);
  if (!latest) {
    throw new RefusedVersion();
  }
  const result = await applyPeerStatus(latest.submissionVersionId, {
    workflow: site.workflow,
    transitionName: REVISE_TRANSITION,
    tx,
  });
  if (!result.ok) {
    throw new RefusedVersion();
  }
}

async function writeVersion(tx: Prisma.TransactionClient, { site, head, version }: NewVersion) {
  const existing = await tx.peerReceivedSubmission.findUnique({ where: { id: head.bId } });
  if (existing && (existing.peer_origin !== head.peerOrigin || existing.a_ref !== head.aRef)) {
    throw new RefusedVersion();
  }
  if (existing) {
    await supersedeLatest(tx, { site, bId: head.bId });
  }
  const submissionId = existing?.submission_id;
  const records = await createReceivedRecords({ site, version, submissionId }, tx);
  const date = formatDate();
  if (!existing) {
    await tx.peerReceivedSubmission.create({
      data: {
        id: head.bId,
        peer_origin: head.peerOrigin,
        a_ref: head.aRef,
        submission_id: records.submissionId,
        date_created: date,
      },
    });
  }
  await tx.peerReceivedVersion.create({
    data: {
      id: uuidv7(),
      received_submission_id: head.bId,
      version: version.version,
      idempotency_key: version.idempotencyKey,
      body_hash: version.bodyHash,
      submission_version_id: records.submissionVersionId,
      files_state: version.filesState,
      date_created: date,
      date_modified: date,
    },
  });
}

export async function addReceivedVersion(added: NewVersion): Promise<boolean> {
  const prisma = await getPrismaClient();
  try {
    await prisma.$transaction((tx) => writeVersion(tx, added));
  } catch (error) {
    if (error instanceof RefusedVersion) {
      return false;
    }
    if (!isUniqueViolation(error)) {
      throw error;
    }
    reportUnexpectedConflict(error);
    return false;
  }
  return true;
}

export async function updateReceivedVersion(bId: string, version: ReceivedVersion) {
  const prisma = await getPrismaClient();
  const row = await prisma.peerReceivedVersion.findUnique({
    where: {
      received_submission_id_version: { received_submission_id: bId, version: version.version },
    },
  });
  if (!row) {
    return;
  }
  if (row.body_hash !== version.bodyHash) {
    await safeSubmissionVersionJsonUpdate(row.submission_version_id, (current) =>
      withReceivedBody(current, version),
    );
  }
  await prisma.peerReceivedVersion.update({
    where: { id: row.id },
    data: {
      idempotency_key: version.idempotencyKey,
      body_hash: version.bodyHash,
      files_state: version.filesState,
      date_modified: formatDate(),
    },
  });
}
