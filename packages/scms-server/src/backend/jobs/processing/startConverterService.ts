import { getConfig } from '../../../app-config.server.js';
import {
  captureTestPubSubMessage,
  devTaskConverterUrl,
  sendJobPubSubMessage,
} from '../pubsub.server.js';

export type ConverterMessageAttributes = {
  /** The bearer (absent when the job is dispatched for exchange). */
  handshake?: string;
  /** `v1` when the worker exchanges its identity for its job token. */
  tokenExchange?: 'v1';
  /** The dispatch's nonce, sent to the exchange with the identity token (with tokenExchange). */
  tokenExchangeNonce?: string;
  jobUrl: string;
  userId: string;
  statusUrl?: string;
  successState?: string;
  failureState?: string;
} & Record<string, string>;

/**
 * Start a converter job processing service via Pub/Sub.
 *
 * Routing (handled by sendJobPubSubMessage):
 *  - test → fake ID, no publish
 *  - development → HTTP stub POST to the local task converter (devTaskConverterUrl)
 *  - production → real GCP Pub/Sub
 */
export async function startConverterService(
  attributes: ConverterMessageAttributes,
  data: Record<string, unknown>,
): Promise<string> {
  // Match `sendJobPubSubMessage` test short-circuit: avoid loading/validating Pub/Sub config
  // when we never publish (tests often omit converterTopic / SA keyfile). The flows suite captures
  // the message instead (captureTestPubSubMessage).
  if (process.env.NODE_ENV === 'test' || process.env.APP_CONFIG_ENV === 'test') {
    return captureTestPubSubMessage('converter', attributes, data);
  }

  const config = await getConfig();

  return sendJobPubSubMessage({
    attributes,
    data,
    pubSub: {
      projectId: config.api.pubsubProjectId ?? 'curvenote-dev-1',
      credentialsJson: config.api.converterSASecretKeyfile ?? '{}',
      topicName: config.api.converterTopic ?? 'scmsTaskConverterTopic',
    },
    devLocalPush: { url: devTaskConverterUrl() },
  });
}
