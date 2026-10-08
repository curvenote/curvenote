import { waitUntil } from '@vercel/functions';
import { PostHog } from 'posthog-node';
import type { Config } from '@/types/app-config.js';

const DEFAULT_API_HOST = 'https://us.i.posthog.com';
const DEFAULT_API_NAME = 'scms-api';
const SEND_TIMEOUT_MS = 3000;

let client: PostHog | undefined;
let clientKey: string | undefined;

/** One client per server instance, replaced only if the token or host changes. */
function getClient(token: string, host: string) {
  const key = `${host}|${token}`;
  if (!client || clientKey !== key) {
    client = new PostHog(token, { host, flushAt: 1, flushInterval: 0 });
    clientKey = key;
  }
  return client;
}

export type ServerEvent = {
  /** The user the event is about. Use the same id the browser identifies by. */
  distinctId: string;
  event: string;
  properties?: Record<string, unknown>;
};

export type CaptureOptions = {
  /**
   * Return immediately and let the send finish after the response (Vercel `waitUntil`). Use on a
   * user-facing request path. Without it the call resolves once the event is sent, for background
   * jobs that need it delivered before they return.
   */
  background?: boolean;
};

/**
 * Sends one server-side PostHog event, tagged with `app` (analytics.posthog.apiName) and
 * `environment` (analytics.posthog.environment). Does nothing when no project token is configured.
 *
 * Never throws and never waits longer than a few seconds: an analytics failure must not interrupt
 * the workflow that called it.
 */
export async function captureServerEvent(
  config: Config,
  input: ServerEvent,
  options: CaptureOptions = {},
): Promise<void> {
  const posthog = config.analytics?.posthog;
  const token = posthog?.projectToken?.trim();
  if (!token) return;
  const send = sendEvent(config, token, input);
  if (options.background) {
    waitUntil(send);
    return;
  }
  await send;
}

async function sendEvent(config: Config, token: string, input: ServerEvent): Promise<void> {
  const posthog = config.analytics?.posthog;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const send = getClient(token, posthog?.apiHost?.trim() || DEFAULT_API_HOST).captureImmediate({
      distinctId: input.distinctId,
      event: input.event,
      properties: {
        ...input.properties,
        app: posthog?.apiName?.trim() || DEFAULT_API_NAME,
        ...(posthog?.environment ? { environment: posthog.environment } : {}),
      },
    });
    const timeout = new Promise<void>((resolve) => {
      timer = setTimeout(resolve, SEND_TIMEOUT_MS);
    });
    await Promise.race([send, timeout]);
  } catch (error) {
    console.error('[posthog] could not send', input.event, error);
  } finally {
    clearTimeout(timer);
  }
}
