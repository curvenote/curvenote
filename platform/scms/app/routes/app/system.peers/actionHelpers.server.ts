import { data } from 'react-router';
import { z } from 'zod';
import { zfd } from 'zod-form-data';
import { PEER_INTEGRATIONS, PEER_STATUSES, pingPeer, type PeerStatus } from '@curvenote/scms-peer';
import {
  addPeer,
  getConfig,
  getPeer,
  getPeerContext,
  removePeer,
  setPeerStatus,
  withValidFormData,
  type SecureContext,
} from '@curvenote/scms-server';
import type { TestResult } from './describeOutcome';

const errorFields = { type: 'general' };

const AddPeerSchema = zfd.formData({
  origin: zfd.text(z.string().trim().min(1, 'Origin is required')),
  integration: zfd.text(
    z.enum(PEER_INTEGRATIONS, `Integration must be one of ${PEER_INTEGRATIONS.join(', ')}`),
  ),
});

const SetPeerStatusSchema = zfd.formData({
  id: zfd.text(z.string().min(1, 'Peer is required')),
  status: zfd.text(z.enum(PEER_STATUSES, `Status must be one of ${PEER_STATUSES.join(', ')}`)),
});

const STATUS_MESSAGES: Record<PeerStatus, string> = {
  INACTIVE: 'Peer deactivated',
  ACTIVE: 'Peer active',
};

const PeerIdSchema = zfd.formData({
  id: zfd.text(z.string().min(1, 'Peer is required')),
});

function notFound() {
  return data({ error: { type: 'general' as const, message: 'Peer not found' } }, { status: 404 });
}

export async function handleAddPeer(ctx: SecureContext, formData: FormData) {
  return withValidFormData(
    AddPeerSchema,
    formData,
    async (payload) => {
      const peer = await addPeer({
        origin: payload.origin,
        integration: payload.integration,
        createdById: ctx.user.id,
      });
      if (!peer) {
        return data(
          { error: { type: 'general' as const, message: 'This peer is already listed' } },
          { status: 409 },
        );
      }
      return { success: true as const, message: 'Peer added as inactive' };
    },
    { errorFields },
  );
}

export async function handleSetPeerStatus(formData: FormData) {
  return withValidFormData(
    SetPeerStatusSchema,
    formData,
    async (payload) => {
      const peer = await setPeerStatus(payload.id, payload.status);
      if (!peer) {
        return notFound();
      }
      return { success: true as const, message: STATUS_MESSAGES[payload.status] };
    },
    { errorFields },
  );
}

export async function handleRemovePeer(formData: FormData) {
  return withValidFormData(
    PeerIdSchema,
    formData,
    async (payload) => {
      const peer = await removePeer(payload.id);
      if (!peer) {
        return notFound();
      }
      return { success: true as const, message: 'Peer removed' };
    },
    { errorFields },
  );
}

export async function handleTestConnection(formData: FormData) {
  return withValidFormData(
    PeerIdSchema,
    formData,
    async (payload): Promise<TestResult | ReturnType<typeof notFound>> => {
      const config = await getConfig();
      const context = getPeerContext(config);
      if (!context) {
        return { outcome: { ok: false, reason: 'no-signing-key' } };
      }
      const peer = await getPeer(payload.id);
      if (!peer) {
        return notFound();
      }
      const outcome = await pingPeer(context, peer);
      return { outcome };
    },
    { errorFields },
  );
}
