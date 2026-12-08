import { Hono } from 'hono';
import type { Context } from 'hono';
import type { RelayNotifyEnvelope } from '@curvenote/check-relay-types';
import {
  WebhookSignatureInvalidError,
  type IngestInstanceConfig,
  type WebhookRequest,
  type WebhookVerifyRequest,
} from '@curvenote/check-plugin-types';
import { registry } from '../../plugins/registry.js';
import { getInstanceConfig, instanceCredentials, relayConfig } from '../../relay-config.js';
import { isUsableNotifySecret, signNotify } from '../../notify-signing.js';
import { validateNotifyUrl } from '../../notify-url-policy.js';

const ingest = new Hono({ strict: false });

function buildHeadersAndQuery(c: Context): {
  headers: Record<string, string>;
  query?: Record<string, string[]>;
} {
  const headers: Record<string, string> = {};
  c.req.raw.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  const query = c.req.queries();
  return {
    headers,
    query: Object.keys(query).length > 0 ? query : undefined,
  };
}

function buildWebhookVerifyRequest(c: Context, rawBody: string): WebhookVerifyRequest {
  const { headers, query } = buildHeadersAndQuery(c);
  return { headers, rawBody, query };
}

function buildWebhookRequest(c: Context, body: unknown, rawBody: string): WebhookRequest {
  const { headers, query } = buildHeadersAndQuery(c);
  return { headers, body, rawBody, query };
}

function buildIngestInstanceConfig(
  instanceId: string,
  instance: { serviceName: string },
  signingSecret: string,
): IngestInstanceConfig {
  return {
    instanceId,
    serviceName: instance.serviceName,
    signingSecret,
  };
}

function nowIso() {
  return new Date().toISOString();
}

let weakSecretReported = false;

/** The signing secret, when its key is long enough; a short one is warned about once. */
function usableSigningSecret(): string | undefined {
  const secret = relayConfig().notifySigningSecret;
  if (!secret) return undefined;
  if (isUsableNotifySecret(secret)) return secret;
  if (!weakSecretReported) {
    weakSecretReported = true;
    console.warn(
      'notifySigningSecret is set but its key is shorter than 32 bytes: notifies are sent unsigned',
    );
  }
  return undefined;
}

async function postNotify(notifyUrl: string, envelope: RelayNotifyEnvelope) {
  // The string signed is the exact string sent. With no secret configured, or one whose key
  // is too short to sign with, the notify is sent unsigned.
  const body = JSON.stringify(envelope);
  const secret = usableSigningSecret();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    // The webhook-id names the run (the check's client id), so the signature binds to it
    ...(secret
      ? signNotify(
          secret,
          body,
          Date.now(),
          envelope.client_id !== 'unknown' ? envelope.client_id : undefined,
        )
      : {}),
  };
  return fetch(notifyUrl, {
    method: 'POST',
    headers,
    body,
    signal: AbortSignal.timeout(10_000),
    // The allow-list vets this URL only; a redirect could point anywhere.
    redirect: 'manual',
  });
}

/**
 * POST /api/v1/ingest/:instanceId
 *
 * Stateless webhook handler. The `instanceId` path segment maps to a service instance config
 * which provides the signing secret and plugin routing.
 * Check context (clientId, notifyUrl) is recovered by the plugin from provider metadata.
 */
async function handleIngest(c: Context, instanceId: string): Promise<Response> {
  let instance;
  try {
    instance = getInstanceConfig(instanceId);
  } catch {
    return c.json({ error: `Unknown service instance: "${instanceId}"` }, 404);
  }

  const plugin = registry.get(instance.serviceName);
  if (!plugin) {
    return c.json({ error: `Service "${instance.serviceName}" not found` }, 404);
  }

  // Fails closed: an instance without a signing secret has no webhooks to verify.
  if (!instance.signingSecret) {
    return c.json({ error: `Webhook ingestion is not enabled for instance "${instanceId}"` }, 404);
  }

  const rawBody = await c.req.text();
  const ingestInstance = buildIngestInstanceConfig(instanceId, instance, instance.signingSecret);
  const verifyRequest = buildWebhookVerifyRequest(c, rawBody);

  try {
    await plugin.verifyWebhook(verifyRequest, ingestInstance);
  } catch (err) {
    if (err instanceof WebhookSignatureInvalidError) {
      return c.json({ error: 'Invalid webhook signature' }, 401);
    }
    console.error('Webhook verification failed:', err instanceof Error ? err.message : err);
    return c.json({ error: 'Webhook verification failed' }, 500);
  }

  let body: unknown;
  try {
    body = rawBody.length === 0 ? null : JSON.parse(rawBody);
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }

  const webhookRequest = buildWebhookRequest(c, body, rawBody);

  let update;
  try {
    update = await plugin.parseWebhook(webhookRequest, ingestInstance);
  } catch (err) {
    console.error('Webhook processing failed:', err instanceof Error ? err.message : err);
    return c.json({ error: 'Webhook processing failed' }, 500);
  }

  if (!update.externalId) {
    return c.json({ error: 'Plugin did not return externalId from webhook' }, 400);
  }

  if (!update.notifyUrl) {
    console.warn(`No notifyUrl recovered from webhook metadata for ${update.externalId}`);
    return c.json({ received: true, forwarded: false });
  }

  const clientId = update.clientId ?? 'unknown';
  const notifyValidation = validateNotifyUrl(update.notifyUrl);
  if (!notifyValidation.ok) {
    console.warn(
      `Rejected notifyUrl recovered from webhook metadata for ${update.externalId}: ${notifyValidation.reason}`,
    );
    return c.json({ received: true, forwarded: false });
  }
  const notifyUrl = notifyValidation.url.toString();

  try {
    const base = {
      check_id: update.externalId,
      client_id: clientId,
      service_name: instance.serviceName,
      occurred_at: nowIso(),
    };

    let notifyEnvelopes: RelayNotifyEnvelope[];

    if (plugin.handleIngestWebhook) {
      const fromPlugin = await plugin.handleIngestWebhook({
        request: webhookRequest,
        instance: ingestInstance,
        parsed: update,
        credentials: instanceCredentials(instance),
        occurredAtIso: base.occurred_at,
      });
      notifyEnvelopes = fromPlugin as unknown as RelayNotifyEnvelope[];
    } else {
      notifyEnvelopes = [];
    }

    if (notifyEnvelopes.length === 0) {
      if (update.status === 'completed') {
        notifyEnvelopes.push({
          event: 'UPLOAD_COMPLETE',
          ...base,
          payload: { upload_status: 'COMPLETE' },
        });
      } else if (update.status === 'error' || update.status === 'failed') {
        notifyEnvelopes.push({
          event: 'UPLOAD_FAILED',
          ...base,
          payload: {
            upload_status: 'ERROR',
            error_message: update.message ?? 'Upload failed',
          },
        });
      } else {
        notifyEnvelopes.push({
          event: 'UPLOAD_PENDING',
          ...base,
          payload: { upload_status: 'PENDING' },
        });
      }
    }

    for (const env of notifyEnvelopes) {
      const notifyRes = await postNotify(notifyUrl, env);
      if (!notifyRes.ok) {
        const redirected = notifyRes.status >= 300 && notifyRes.status < 400;
        console.error(
          `Notify forwarding failed for ${update.externalId}: ${notifyRes.status}${redirected ? ' (redirect not followed)' : ''}`,
        );
      }
    }
  } catch (error) {
    console.error(
      `Notify forwarding error for ${update.externalId}:`,
      error instanceof Error ? error.message : error,
    );
  }

  return c.json({ received: true });
}

ingest.post('/:instanceId', (c) => handleIngest(c, c.req.param('instanceId')));

ingest.post('/:instanceId/:uniqueId', (c) => handleIngest(c, c.req.param('instanceId')));

export { ingest };
