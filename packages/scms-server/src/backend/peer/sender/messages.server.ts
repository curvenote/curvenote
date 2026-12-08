import { formatDate } from '@curvenote/common';
import type { Prisma } from '@curvenote/scms-db';
import type { StatusMessage } from '@curvenote/scms-peer';
import { uuidv7 } from 'uuidv7';
import { getPrismaClient } from '../../prisma.server.js';
import { isUniqueViolation, uniqueConstraintOf } from '../receiver/unique.js';

const SEEN = 'PeerMessage_direction_peer_origin_message_id_key';

export async function recordInMessage(
  receiverOrigin: string,
  message: StatusMessage,
): Promise<boolean> {
  const prisma = await getPrismaClient();
  try {
    await prisma.peerMessage.create({
      data: {
        id: uuidv7(),
        direction: 'in',
        peer_origin: receiverOrigin,
        message_id: message.id,
        a_ref: message.aRef,
        b_id: message.bId,
        version: message.version,
        seq: message.seq,
        type: message.type,
        data: message.data as Prisma.InputJsonObject,
        state: 'recorded',
        date_created: message.sentAt,
        date_modified: formatDate(),
      },
    });
  } catch (error) {
    if (!isUniqueViolation(error)) {
      throw error;
    }
    const constraint = uniqueConstraintOf(error);
    if (constraint !== SEEN) {
      console.error(`Message ${message.id} hit ${constraint}, so it was not recorded`);
    }
    return false;
  }
  return true;
}
