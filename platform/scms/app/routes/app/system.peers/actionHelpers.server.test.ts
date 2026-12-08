/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  addPeer,
  getConfig,
  getPeer,
  getPeerContext,
  removePeer,
  setPeerStatus,
  type SecureContext,
} from '@curvenote/scms-server';
import { pingPeer } from '@curvenote/scms-peer';
import {
  handleAddPeer,
  handleRemovePeer,
  handleSetPeerStatus,
  handleTestConnection,
} from './actionHelpers.server.js';

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...(actual as object),
    addPeer: vi.fn(),
    setPeerStatus: vi.fn(),
    removePeer: vi.fn(),
    getPeer: vi.fn(),
    getConfig: vi.fn(),
    getPeerContext: vi.fn(),
  };
});

vi.mock('@curvenote/scms-peer', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...(actual as object), pingPeer: vi.fn() };
});

const ctx = { user: { id: 'user-1' } } as SecureContext;

function form(values: Record<string, string>): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) {
    formData.set(key, value);
  }
  return formData;
}

function statusOf(result: unknown): number | undefined {
  return (result as { init?: { status?: number } }).init?.status;
}

function errorOf(result: unknown): { type?: string; message?: string } | undefined {
  return (result as { data?: { error?: { type?: string; message?: string } } }).data?.error;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getConfig).mockResolvedValue({ api: { url: 'https://scms.example/v1' } } as never);
});

describe('handleAddPeer', () => {
  it('adds an inactive peer recording who added it', async () => {
    vi.mocked(addPeer).mockResolvedValue({} as never);
    await handleAddPeer(
      ctx,
      form({ origin: 'https://receiver.example', integration: 'submission-receiver' }),
    );
    expect(addPeer).toHaveBeenCalledWith({
      origin: 'https://receiver.example',
      integration: 'submission-receiver',
      createdById: 'user-1',
    });
  });

  it('an origin the store refuses comes back as a form error naming the reason', async () => {
    vi.mocked(addPeer).mockRejectedValue(
      new Error('https://receiver.example/v1 is not a peer origin: it has a path'),
    );
    const result = await handleAddPeer(
      ctx,
      form({ origin: 'https://receiver.example/v1', integration: 'submission-receiver' }),
    );
    expect(statusOf(result)).toBe(400);
    expect(errorOf(result)).toMatchObject({
      type: 'general',
      message: 'https://receiver.example/v1 is not a peer origin: it has a path',
    });
  });

  it('add rejects an unknown integration', async () => {
    const result = await handleAddPeer(
      ctx,
      form({ origin: 'https://receiver.example', integration: 'jobs' }),
    );
    expect(statusOf(result)).toBe(400);
    expect(addPeer).not.toHaveBeenCalled();
  });

  it('add asks for a direction when none is sent', async () => {
    const result = await handleAddPeer(ctx, form({ origin: 'https://partner.example' }));
    expect(statusOf(result)).toBe(400);
    expect(addPeer).not.toHaveBeenCalled();
  });

  it('add answers 409 when the peer already exists', async () => {
    vi.mocked(addPeer).mockResolvedValue(null);
    const result = await handleAddPeer(
      ctx,
      form({ origin: 'https://receiver.example', integration: 'submission-receiver' }),
    );
    expect(statusOf(result)).toBe(409);
    expect(errorOf(result)).toEqual({ type: 'general', message: 'This peer is already listed' });
  });

  it('add says the peer is inactive', async () => {
    vi.mocked(addPeer).mockResolvedValue({} as never);
    const result = await handleAddPeer(
      ctx,
      form({ origin: 'https://receiver.example', integration: 'submission-receiver' }),
    );
    expect(result).toEqual({ success: true, message: 'Peer added as inactive' });
  });
});

describe('handleSetPeerStatus', () => {
  it('set-status only takes INACTIVE or ACTIVE', async () => {
    for (const status of ['DELETED', 'PENDING', 'PAUSED']) {
      const result = await handleSetPeerStatus(form({ id: 'p1', status }));
      expect(statusOf(result)).toBe(400);
    }
    expect(setPeerStatus).not.toHaveBeenCalled();
  });

  it('activates a peer', async () => {
    vi.mocked(setPeerStatus).mockResolvedValue({} as never);
    await handleSetPeerStatus(form({ id: 'p1', status: 'ACTIVE' }));
    expect(setPeerStatus).toHaveBeenCalledWith('p1', 'ACTIVE');
  });

  it('says which status the peer is in now', async () => {
    vi.mocked(setPeerStatus).mockResolvedValue({} as never);
    const inactive = await handleSetPeerStatus(form({ id: 'p1', status: 'INACTIVE' }));
    const active = await handleSetPeerStatus(form({ id: 'p1', status: 'ACTIVE' }));
    expect(inactive).toEqual({ success: true, message: 'Peer deactivated' });
    expect(active).toEqual({ success: true, message: 'Peer active' });
  });

  it('answers 404 for a missing peer', async () => {
    vi.mocked(setPeerStatus).mockResolvedValue(null);
    const result = await handleSetPeerStatus(form({ id: 'p1', status: 'ACTIVE' }));
    expect(statusOf(result)).toBe(404);
    expect(errorOf(result)).toEqual({ type: 'general', message: 'Peer not found' });
  });
});

describe('handleRemovePeer', () => {
  it('removes a peer', async () => {
    vi.mocked(removePeer).mockResolvedValue({} as never);
    await handleRemovePeer(form({ id: 'p1' }));
    expect(removePeer).toHaveBeenCalledWith('p1');
  });

  it('answers 404 for a missing peer', async () => {
    vi.mocked(removePeer).mockResolvedValue(null);
    const result = await handleRemovePeer(form({ id: 'p1' }));
    expect(statusOf(result)).toBe(404);
  });
});

describe('handleTestConnection', () => {
  it('test-connection with no keys says so', async () => {
    vi.mocked(getPeerContext).mockReturnValue(null);
    const result = await handleTestConnection(form({ id: 'p1' }));
    expect(result).toEqual({ outcome: { ok: false, reason: 'no-signing-key' } });
  });

  it('answers 404 for a missing peer without pinging anyone', async () => {
    vi.mocked(getPeerContext).mockReturnValue({} as never);
    vi.mocked(getPeer).mockResolvedValue(null);
    const result = await handleTestConnection(form({ id: 'p1' }));
    expect(statusOf(result)).toBe(404);
    expect(pingPeer).not.toHaveBeenCalled();
  });

  it('pings the peer it was asked about', async () => {
    const peer = { id: 'p1', origin: 'https://receiver.example' };
    vi.mocked(getPeerContext).mockReturnValue({} as never);
    vi.mocked(getPeer).mockResolvedValue(peer as never);
    vi.mocked(pingPeer).mockResolvedValue({ ok: true });
    const result = await handleTestConnection(form({ id: 'p1' }));
    expect(getPeer).toHaveBeenCalledWith('p1');
    expect(pingPeer).toHaveBeenCalledWith({}, peer);
    expect(result).toEqual({ outcome: { ok: true } });
  });
});
