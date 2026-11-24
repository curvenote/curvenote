import { getConfig } from '../../../app-config.server.js';
import { devTaskConverterUrl, sendJobPubSubMessage } from '../pubsub.server.js';

export type CheckMessageAttributes = {
  /** The bearer (absent when the job is dispatched for exchange). */
  handshake?: string;
  /** `v1` when the worker exchanges its identity for its job token. */
  tokenExchange?: 'v1';
  /** The dispatch's nonce, sent to the exchange with the identity token (with tokenExchange). */
  tokenExchangeNonce?: string;
  job_url?: string;
} & Record<string, string>;

/**
 * Start a check job processing service via Pub/Sub.
 * `data` is the JSON body for the message (aligned with dispatch/converter);
 * attributes may omit `job_id` — it is filled from `data.job_id` when missing.
 *
 * Routing (handled by sendJobPubSubMessage):
 *  - test → fake ID, no publish
 *  - development → HTTP stub POST to the local task converter (devTaskConverterUrl)
 *  - production → real GCP Pub/Sub
 */
export async function startCheckProcessingService(
  attributes: CheckMessageAttributes,
  data: Record<string, unknown>,
) {
  const config = await getConfig();

  return sendJobPubSubMessage({
    attributes,
    data,
    pubSub: {
      projectId: config.api.pubsubProjectId ?? 'curvenote-dev-1',
      credentialsJson: config.api.checkSASecretKeyfile ?? '{}',
      topicName: config.api.checkTopic ?? 'scmsCheckTopic',
    },
    devLocalPush: { url: devTaskConverterUrl() },
  });
}
