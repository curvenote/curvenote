import {
  isPeerIntegration,
  parsePeerOrigin,
  type PeerIntegration,
  type PeerRow,
  type PeerStatus,
  type PeerStore,
} from '@curvenote/scms-peer';
import { uuidv7 } from 'uuidv7';
import { getConfig } from '../../app-config.server.js';
import { getPrismaClient } from '../prisma.server.js';

const REPLAY_RECORD_GRACE_SECONDS = 600;

export type PeerDTO = PeerRow & { id: string; date_created: string };

type AddPeerInput = { origin: string; integration: PeerIntegration; createdById: string };

type PeerRecord = {
  id: string;
  origin: string;
  integration: string;
  status: PeerStatus;
  date_created: string;
};

function toDTO(record: PeerRecord): PeerDTO | null {
  if (!isPeerIntegration(record.integration)) {
    return null;
  }
  return {
    id: record.id,
    origin: record.origin,
    integration: record.integration,
    status: record.status,
    date_created: record.date_created,
  };
}

const UNIQUE_VIOLATION = 'P2002';
const RECORD_NOT_FOUND = 'P2025';

function hasPrismaCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === code;
}

async function nullOnPrismaCode<T>(code: string, write: () => Promise<T>): Promise<T | null> {
  try {
    return await write();
  } catch (error) {
    if (hasPrismaCode(error, code)) {
      return null;
    }
    throw error;
  }
}

export function createDbPeerStore(): PeerStore {
  return {
    async find(origin, integration) {
      const prisma = await getPrismaClient();
      const peer = await prisma.peer.findUnique({
        where: { origin_integration: { origin, integration } },
      });
      if (!peer) {
        return null;
      }
      return { origin: peer.origin, integration, status: peer.status };
    },
    async claimJti(issuer, jti, expiresAt) {
      const prisma = await getPrismaClient();
      const now = new Date();
      const cutoff = new Date(now.getTime() - REPLAY_RECORD_GRACE_SECONDS * 1000);
      await prisma.peerTokenUse.deleteMany({
        where: { expires_at: { lt: cutoff.toISOString() } },
      });
      try {
        await prisma.peerTokenUse.create({
          data: {
            issuer,
            jti,
            expires_at: new Date(expiresAt * 1000).toISOString(),
            date_created: now.toISOString(),
          },
        });
        return true;
      } catch (error) {
        if (hasPrismaCode(error, UNIQUE_VIOLATION)) {
          return false;
        }
        throw error;
      }
    },
  };
}

export async function listPeers(): Promise<PeerDTO[]> {
  const prisma = await getPrismaClient();
  const peers = await prisma.peer.findMany({ orderBy: { date_created: 'asc' } });
  return peers.map(toDTO).filter((peer): peer is PeerDTO => peer !== null);
}

export async function getPeer(id: string): Promise<PeerDTO | null> {
  const prisma = await getPrismaClient();
  const peer = await prisma.peer.findUnique({ where: { id } });
  if (!peer) {
    return null;
  }
  return toDTO(peer);
}

export async function addPeer(input: AddPeerInput): Promise<PeerDTO | null> {
  const config = await getConfig();
  const origin = parsePeerOrigin(input.origin, config.api.url);
  const prisma = await getPrismaClient();
  const now = new Date().toISOString();
  const peer = await nullOnPrismaCode(UNIQUE_VIOLATION, () =>
    prisma.peer.create({
      data: {
        id: uuidv7(),
        origin,
        integration: input.integration,
        status: 'INACTIVE',
        created_by_id: input.createdById,
        date_created: now,
        date_modified: now,
      },
    }),
  );
  if (!peer) {
    return null;
  }
  return toDTO(peer);
}

export async function setPeerStatus(id: string, status: PeerStatus): Promise<PeerDTO | null> {
  const prisma = await getPrismaClient();
  const peer = await nullOnPrismaCode(RECORD_NOT_FOUND, () =>
    prisma.peer.update({
      where: { id },
      data: { status, date_modified: new Date().toISOString() },
    }),
  );
  if (!peer) {
    return null;
  }
  return toDTO(peer);
}

export async function removePeer(id: string): Promise<PeerDTO | null> {
  const prisma = await getPrismaClient();
  const peer = await nullOnPrismaCode(RECORD_NOT_FOUND, () =>
    prisma.peer.delete({ where: { id } }),
  );
  if (!peer) {
    return null;
  }
  return toDTO(peer);
}
