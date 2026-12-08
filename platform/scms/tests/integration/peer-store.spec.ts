/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { uuidv7 } from 'uuidv7';
import {
  addPeer,
  createDbPeerStore,
  getPeer,
  getPrismaClient,
  listPeers,
  removePeer,
  setPeerStatus,
} from '@curvenote/scms-server';

const issuer = `https://issuer-${uuidv7()}.example`;
const created: string[] = [];

function uniqueOrigin() {
  return `https://peer-${uuidv7()}.example`;
}

function nowSeconds() {
  return Math.floor(Date.now() / 1000);
}

afterEach(async () => {
  const prisma = await getPrismaClient();
  await prisma.peer.deleteMany({ where: { id: { in: created.splice(0) } } });
  await prisma.peerTokenUse.deleteMany({ where: { issuer } });
});

async function add(origin: string) {
  const peer = await addPeer({
    origin,
    integration: 'submission-receiver',
    createdById: 'user-1',
  });
  if (peer) {
    created.push(peer.id);
  }
  return peer;
}

describe('peer store', () => {
  test('a peer added as https://Receiver.example/ is found as https://receiver.example', async () => {
    const host = `receiver-${uuidv7()}.example`;
    await add(`https://${host.toUpperCase()}/`);
    const found = await createDbPeerStore().find(`https://${host}`, 'submission-receiver');
    expect(found).toEqual({
      origin: `https://${host}`,
      integration: 'submission-receiver',
      status: 'INACTIVE',
    });
  });

  test('the same origin and integration added twice gives no second peer', async () => {
    const origin = uniqueOrigin();
    const first = await add(origin);
    const second = await add(origin);
    expect(first).not.toBeNull();
    expect(second).toBeNull();
  });

  test('an origin with a path is refused with its reason', async () => {
    const origin = `${uniqueOrigin()}/v1`;
    await expect(add(origin)).rejects.toThrow(`${origin} is not a peer origin: it has a path`);
  });

  test('a peer can be listed, read, activated and removed', async () => {
    const origin = uniqueOrigin();
    const peer = await add(origin);
    if (!peer) {
      throw new Error('peer was not added');
    }
    const listed = await listPeers();
    expect(listed.map((p) => p.id)).toContain(peer.id);
    const read = await getPeer(peer.id);
    expect(read).toEqual(peer);
    const updated = await setPeerStatus(peer.id, 'ACTIVE');
    expect(updated?.status).toBe('ACTIVE');
    const removed = await removePeer(peer.id);
    expect(removed?.id).toBe(peer.id);
    const found = await createDbPeerStore().find(origin, 'submission-receiver');
    expect(found).toBeNull();
  });

  test('a row with an integration scms-peer does not name is neither listed nor read', async () => {
    const prisma = await getPrismaClient();
    const id = uuidv7();
    const now = new Date().toISOString();
    await prisma.peer.create({
      data: {
        id,
        origin: uniqueOrigin(),
        integration: 'jobs-runner',
        status: 'ACTIVE',
        created_by_id: 'user-1',
        date_created: now,
        date_modified: now,
      },
    });
    created.push(id);
    const listed = await listPeers();
    const read = await getPeer(id);
    expect(listed.map((p) => p.id)).not.toContain(id);
    expect(read).toBeNull();
  });

  test('a missing peer is read, updated and removed as null', async () => {
    const id = uuidv7();
    const read = await getPeer(id);
    const updated = await setPeerStatus(id, 'ACTIVE');
    const removed = await removePeer(id);
    expect(read).toBeNull();
    expect(updated).toBeNull();
    expect(removed).toBeNull();
  });

  test('a token id is claimed once', async () => {
    const store = createDbPeerStore();
    const jti = uuidv7();
    const first = await store.claimJti(issuer, jti, nowSeconds() + 300);
    const again = await store.claimJti(issuer, jti, nowSeconds() + 300);
    expect(first).toBe(true);
    expect(again).toBe(false);
  });

  test('two claims of the same token id at once: exactly one wins', async () => {
    const store = createDbPeerStore();
    const jti = uuidv7();
    const expiresAt = nowSeconds() + 300;
    const results = await Promise.all([
      store.claimJti(issuer, jti, expiresAt),
      store.claimJti(issuer, jti, expiresAt),
    ]);
    expect(results.sort()).toEqual([false, true]);
  });

  test('a token id that expires exactly now is still refused when claimed again', async () => {
    const store = createDbPeerStore();
    const jti = uuidv7();
    const expiresAt = nowSeconds() + 300;
    const first = await store.claimJti(issuer, jti, expiresAt);
    expect(first).toBe(true);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(expiresAt * 1000);
      const again = await store.claimJti(issuer, jti, expiresAt);
      expect(again).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  test('a token id claimed again 500 ms past expiresAt is still refused', async () => {
    const store = createDbPeerStore();
    const jti = uuidv7();
    const expiresAt = nowSeconds() + 300;
    const first = await store.claimJti(issuer, jti, expiresAt);
    expect(first).toBe(true);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(expiresAt * 1000 + 500);
      const again = await store.claimJti(issuer, jti, expiresAt);
      expect(again).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  test('a token id is still refused 2 minutes past expiresAt, after another claim ran the cleanup: a request still in flight cannot replay it', async () => {
    const store = createDbPeerStore();
    const jti = uuidv7();
    const expiresAt = nowSeconds() + 300;
    const first = await store.claimJti(issuer, jti, expiresAt);
    expect(first).toBe(true);
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime((expiresAt + 120) * 1000);
      const other = await store.claimJti(issuer, uuidv7(), expiresAt + 420);
      const again = await store.claimJti(issuer, jti, expiresAt);
      expect(other).toBe(true);
      expect(again).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  test('a token id more than 10 minutes past expiresAt is cleaned up on the next claim', async () => {
    const store = createDbPeerStore();
    const prisma = await getPrismaClient();
    const old = uuidv7();
    await store.claimJti(issuer, old, nowSeconds() - 601);
    await store.claimJti(issuer, uuidv7(), nowSeconds() + 300);
    const left = await prisma.peerTokenUse.findFirst({ where: { issuer, jti: old } });
    expect(left).toBeNull();
  });
});
