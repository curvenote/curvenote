import type { ReceiverDeps, ReceiverUnit } from '@curvenote/submission-receiver';
import { getPrismaClient } from '../../prisma.server.js';
import { insertOut } from './outbox.server.js';
import type { ReceivingSite } from './records.server.js';
import { findReceivedByBId, settleReceivedFiles } from './submissions.server.js';
import { isUniqueViolation } from './unique.js';
import { createDbReceiverWorkflow } from './workflow.server.js';

const ATTEMPTS = 3;

type Unit = { site: ReceivingSite; actorId?: string };

export function receiverTransaction({
  site,
  actorId,
}: Unit): NonNullable<ReceiverDeps['transaction']> {
  return async <T>(work: (unit: ReceiverUnit) => Promise<T>): Promise<T> => {
    const prisma = await getPrismaClient();
    for (let attempt = 1; ; attempt += 1) {
      try {
        const result = await prisma.$transaction((tx) =>
          work({
            store: {
              findByBId: (bId) => findReceivedByBId(bId, tx),
              settleFiles: (bId, version, state) =>
                settleReceivedFiles({ bId, version, state }, tx),
              enqueue: (message, entry) => insertOut(tx, message, entry),
            },
            workflow: createDbReceiverWorkflow(site.workflow, actorId, tx),
          }),
        );
        return result;
      } catch (error) {
        if (attempt >= ATTEMPTS || !isUniqueViolation(error)) {
          throw error;
        }
      }
    }
  };
}
