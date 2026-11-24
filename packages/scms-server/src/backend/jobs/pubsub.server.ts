/** GCP Pub/Sub client targeting (topic id or full resource name, per @google-cloud/pubsub). */
export type PubSubTarget = {
  projectId: string;
  credentialsJson: string;
  topicName: string;
};

/**
 * Simulated Pub/Sub push to a local HTTP endpoint (dev only).
 * The POST body matches real push shape: `message` + optional base64 `data`.
 */
export type DevLocalPush = {
  url: string;
};

/**
 * The local task converter that development pushes jobs to: :8080, or
 * SCMS_TASK_CONVERTER_URL in platform/scms/.env.
 */
export function devTaskConverterUrl(): string {
  return process.env.SCMS_TASK_CONVERTER_URL || 'http://127.0.0.1:8080/';
}

export type PubSubMessageArgs = {
  attributes: Record<string, string>;
  data?: Record<string, unknown>;
  pubSub: PubSubTarget;
  /** Local HTTP endpoint to simulate a Pub/Sub push in development. */
  devLocalPush?: DevLocalPush;
};

type PubSubPayload = {
  projectId: string;
  credentialsJson: string;
  topicName: string;
  attributes: Record<string, string>;
  data?: Record<string, unknown>;
};

/**
 * Ensures `job_id` is present on Pub/Sub attributes when it can be inferred from `data`
 * (`job_id` or `taskId`, e.g. converter payload).
 */
export function withJobIdInAttributes(
  attributes: Record<string, string>,
  data?: Record<string, unknown>,
): Record<string, string> {
  if (attributes.job_id) {
    return attributes;
  }
  const jid = data?.job_id ?? data?.taskId;
  if (typeof jid === 'string' && jid.length > 0) {
    return { ...attributes, job_id: jid };
  }
  return attributes;
}

/** HTTP push envelope matching Pub/Sub push JSON (`message.attributes` + optional base64 `message.data`). */
function buildPubSubPushBody(attributes: Record<string, string>, data?: Record<string, unknown>) {
  return {
    message: {
      attributes,
      ...(data !== undefined
        ? { data: Buffer.from(JSON.stringify(data), 'utf-8').toString('base64') }
        : {}),
    },
  };
}

/**
 * Test-only seam (the handshake flows suite, `platform/scms/tests/flows`): under the test config,
 * when `SCMS_TEST_PUBSUB_CAPTURE_URL` names a URL, the message that would be published is POSTed
 * there as a Pub/Sub push envelope (the topic in the `x-scms-test-topic` header), so the suite can
 * deliver exactly that message to a worker. Without the variable, test mode publishes nothing, as
 * before. Never logs the attributes (they carry the job's token).
 */
export const TEST_PUBSUB_CAPTURE_URL_ENV = 'SCMS_TEST_PUBSUB_CAPTURE_URL';

export async function captureTestPubSubMessage(
  topicName: string,
  attributes: Record<string, string>,
  data?: Record<string, unknown>,
): Promise<string> {
  const url = process.env[TEST_PUBSUB_CAPTURE_URL_ENV];
  if (!url) return 'testPubSubId';
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-scms-test-topic': topicName },
    body: JSON.stringify(buildPubSubPushBody(withJobIdInAttributes(attributes, data), data)),
  });
  if (!response.ok) throw new Error(`Test Pub/Sub capture answered ${response.status}`);
  const body = (await response.json().catch(() => ({}))) as { messageId?: unknown };
  return typeof body.messageId === 'string' ? body.messageId : 'testPubSubId';
}

async function sendViaPubSub(spec: PubSubPayload): Promise<string> {
  // Loaded on first publish: the Pub/Sub client brings in the gRPC stack, hundreds of files that
  // would otherwise load on every cold start.
  const { PubSub } = await import('@google-cloud/pubsub');
  const pubSubClient = new PubSub({
    projectId: spec.projectId,
    credentials: JSON.parse(spec.credentialsJson),
  });
  const message =
    spec.data !== undefined
      ? {
          data: Buffer.from(JSON.stringify(spec.data), 'utf-8'),
          attributes: spec.attributes,
        }
      : { attributes: spec.attributes };
  return pubSubClient.topic(spec.topicName).publishMessage(message);
}

/**
 * Shared Pub/Sub publisher with automatic routing:
 *
 * 1. **Test** (`NODE_ENV=test` or `APP_CONFIG_ENV=test`) → returns fake ID, no publishing (or, for
 *    the flows suite, hands the message to `captureTestPubSubMessage`)
 * 2. **Dev HTTP stub** (`NODE_ENV=development`, `devLocalPush` provided)
 *    → POSTs a Pub/Sub-shaped envelope directly to the local URL (fire-and-forget)
 * 3. **Production** → uses `@google-cloud/pubsub` client with real GCP credentials
 */
export async function sendJobPubSubMessage(args: PubSubMessageArgs): Promise<string> {
  const { data, pubSub, devLocalPush } = args;
  const attributes = withJobIdInAttributes(args.attributes, data);

  // 1. Test mode — no publishing (the flows suite captures the message instead)
  if (process.env.NODE_ENV === 'test' || process.env.APP_CONFIG_ENV === 'test') {
    return captureTestPubSubMessage(pubSub.topicName, attributes, data);
  }

  // 2. Dev HTTP stub — simulate push to local worker endpoint
  if (process.env.NODE_ENV === 'development' && devLocalPush) {
    const body = buildPubSubPushBody(attributes, data);
    fetch(devLocalPush.url, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json' },
    }).then(
      (res) => console.info('[dev local push]', devLocalPush.url, res.status),
      (err) => console.error('[dev local push]', devLocalPush.url, err),
    );
    return 'devLocalPushId';
  }

  // 3. Production — real GCP Pub/Sub
  return sendViaPubSub({ ...pubSub, attributes, data });
}
