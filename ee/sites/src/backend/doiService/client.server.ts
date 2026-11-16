/** Reasons carry an HTTP status or a `fetchFailureName` only: the request carries the service token. */
import { z } from 'zod';
import { fetchFailureName } from '../fetchFailure.js';
import type { DoiServiceConfig } from './config.server.js';

const TIMEOUT_MS = 10_000;

const ExistingSchema = z.object({ record: z.object({ url: z.string() }) });

export type AddDoiAnswer =
  | { state: 'added' }
  | { state: 'exists'; url: string }
  | { state: 'retry'; reason: string }
  | { state: 'rejected'; reason: string };

async function send(
  service: DoiServiceConfig,
  path: string,
  init: { method: 'GET' | 'POST'; headers?: Record<string, string>; body?: string },
  doFetch: typeof fetch = fetch,
): Promise<{ resp: Response } | { reason: string }> {
  try {
    const resp = await doFetch(`${service.url}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${service.token}`, ...init.headers },
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return { resp };
  } catch (e) {
    return {
      reason: `DOI service request failed: ${fetchFailureName(e)}`,
    };
  }
}

function isRedirect(status: number) {
  return status >= 300 && status < 400;
}

function statusReason(status: number) {
  if (isRedirect(status)) {
    return `DOI service redirected (${status})`;
  }
  if (status === 401 || status === 403) {
    return `DOI service refused the token (${status})`;
  }
  return `DOI service answered ${status}`;
}

function isRetryable(status: number) {
  return isRedirect(status) || status === 401 || status === 403 || status === 429 || status >= 500;
}

export async function addDoiRecord(
  service: DoiServiceConfig,
  record: { doi: string; url: string },
  opts?: { fetch?: typeof fetch },
): Promise<AddDoiAnswer> {
  const sent = await send(
    service,
    '/v1/dois',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ doi: record.doi, url: record.url, origin: service.origin }),
    },
    opts?.fetch,
  );
  if ('reason' in sent) {
    return { state: 'retry', reason: sent.reason };
  }
  const { resp } = sent;
  if (resp.status === 201) {
    return { state: 'added' };
  }
  if (resp.status === 409) {
    const existing = ExistingSchema.safeParse(await resp.json().catch(() => undefined));
    if (!existing.success) {
      return { state: 'rejected', reason: 'DOI service answered 409 without the existing record' };
    }
    return { state: 'exists', url: existing.data.record.url };
  }
  const reason = statusReason(resp.status);
  return isRetryable(resp.status) ? { state: 'retry', reason } : { state: 'rejected', reason };
}

type DoiServiceCheck = { state: 'ok' } | { state: 'failed'; reason: string };

export async function checkDoiService(
  service: DoiServiceConfig,
  opts?: { fetch?: typeof fetch },
): Promise<DoiServiceCheck> {
  const sent = await send(service, '/v1/dois?limit=1', { method: 'GET' }, opts?.fetch);
  if ('reason' in sent) {
    return { state: 'failed', reason: sent.reason };
  }
  if (sent.resp.status === 200) {
    return { state: 'ok' };
  }
  return { state: 'failed', reason: statusReason(sent.resp.status) };
}
