/* eslint-disable import/no-extraneous-dependencies */
import type { Workflow } from '@curvenote/scms-core';
import {
  createManualClock,
  createSignedRequest,
  jwksResponse,
  RECEIVER_INTEGRATION,
  WEBHOOK_PATH,
  type MessageActions,
  type PeerContext,
  type StatusMessage,
} from '@curvenote/scms-peer';
import {
  createFakeKeyPair,
  createFakeVerifier,
  createMemoryNetwork,
  createMemoryPeerStore,
  createSequentialIds,
} from '@curvenote/scms-peer/memory';
import { createDbSenderStore, createDbSenderWorkflow } from '@curvenote/scms-server';
import { createSender } from '@curvenote/submission-sender';

const SENDER = 'https://sender.example';

type WebhookSender = { receiverOrigin: string; workflow: Workflow; actions: MessageActions };

export function webhookSender({ receiverOrigin, workflow, actions }: WebhookSender) {
  const network = createMemoryNetwork({ mode: 'auto' });
  const peers = createMemoryPeerStore([
    { integration: RECEIVER_INTEGRATION, origin: receiverOrigin, status: 'ACTIVE' },
  ]);
  const clock = createManualClock(Date.now());
  const contextFor = (origin: string): PeerContext => {
    const transport = network.transportFor(origin);
    const nextId = createSequentialIds();
    return {
      origin,
      keys: createFakeKeyPair(origin),
      verifier: createFakeVerifier(transport),
      peers,
      clock,
      transport,
      newId: (prefix) => `${new URL(origin).hostname}_${nextId(prefix)}`,
    };
  };
  const receiver = contextFor(receiverOrigin);
  network.register(receiverOrigin, async () => jwksResponse(receiver.keys.jwks));
  const sender = createSender({
    context: contextFor(SENDER),
    receiverOrigin,
    store: createDbSenderStore(receiverOrigin),
    workflow: createDbSenderWorkflow(workflow),
    actions,
  });
  return async (message: StatusMessage) => {
    const request = await createSignedRequest(`${SENDER}${WEBHOOK_PATH}`, JSON.stringify(message), {
      context: receiver,
      audience: SENDER,
    });
    return sender.handle(request);
  };
}
