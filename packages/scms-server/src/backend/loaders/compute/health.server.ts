import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { ComputeHealth, ComputeHubKindValue } from '@curvenote/scms-core';

const TIMEOUT_MS = 8000;

export type ComputeHubTarget = { kind: ComputeHubKindValue; url: string };

type Deps = {
  fetch: typeof fetch;
  resolve: (hostname: string) => Promise<{ address: string }[]>;
  now: () => number;
};

const defaultDeps: Deps = {
  fetch: (...args) => fetch(...args),
  resolve: (hostname) => lookup(hostname, { all: true }),
  now: () => Date.now(),
};

function isPrivateIPv4(address: string) {
  const [a, b] = address.split('.').map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224
  );
}

/** Loopback, private, link-local and other addresses SCMS must never be asked to call. */
export function isPrivateAddress(address: string): boolean {
  if (isIP(address) === 4) return isPrivateIPv4(address);
  const lower = address.toLowerCase();
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIPv4(mapped[1]);
  return (
    lower === '::' ||
    lower === '::1' ||
    lower.startsWith('fc') ||
    lower.startsWith('fd') ||
    /^fe[89ab]/.test(lower) ||
    lower.startsWith('ff')
  );
}

/**
 * The hub's URL, if SCMS may call it: https, on a public address. Health checks run from SCMS, so
 * without this a hub's URL could make it call services on its own network.
 */
async function publicHttpsUrl(url: string, deps: Deps): Promise<URL | string> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return `${url} isn't a valid URL.`;
  }
  if (parsed.protocol !== 'https:') return 'Only https servers can be checked.';
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    return 'Servers on a private network can’t be checked.';
  }
  let addresses: string[];
  try {
    addresses = isIP(hostname)
      ? [hostname]
      : (await deps.resolve(hostname)).map(({ address }) => address);
  } catch {
    return `Couldn’t find ${hostname}. Check the address.`;
  }
  if (addresses.length === 0 || addresses.some(isPrivateAddress)) {
    return 'Servers on a private network can’t be checked.';
  }
  if (!parsed.pathname.endsWith('/')) parsed.pathname += '/';
  return parsed;
}

async function getJson(
  url: URL,
  deps: Deps,
): Promise<{ status: number; body?: unknown; latencyMs: number }> {
  const start = deps.now();
  const response = await deps.fetch(url, {
    headers: { Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const latencyMs = Math.round(deps.now() - start);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  return { status: response.status, body, latencyMs };
}

function unreachable(error: unknown) {
  if (error instanceof Error && error.name === 'TimeoutError') {
    return `No answer within ${TIMEOUT_MS / 1000} seconds.`;
  }
  return 'Couldn’t connect to the server.';
}

function stringValues(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const entries = Object.entries(value).filter(([, v]) => typeof v === 'string');
  return entries.length > 0 ? (Object.fromEntries(entries) as Record<string, string>) : undefined;
}

/** BinderHub answers `/health` with `{ ok, checks: [{ service, ok }] }` and lists `/versions`. */
async function checkBinder(base: URL, deps: Deps) {
  const health = await getJson(new URL('health', base), deps);
  const body = health.body as { ok?: unknown; checks?: unknown } | undefined;
  if (typeof body?.ok !== 'boolean') {
    return {
      ok: false,
      latencyMs: health.latencyMs,
      message: `The server answered ${health.status}, but not as a BinderHub does. Check the URL.`,
    };
  }
  const checks = Array.isArray(body.checks)
    ? body.checks
        .filter((c) => c && typeof c.service === 'string')
        .map((c) => ({ service: String(c.service), ok: c.ok === true }))
    : undefined;
  let versions: Record<string, string> | undefined;
  try {
    versions = stringValues((await getJson(new URL('versions', base), deps)).body);
  } catch {
    versions = undefined;
  }
  return {
    ok: body.ok,
    latencyMs: health.latencyMs,
    checks,
    versions,
    message: body.ok
      ? 'BinderHub is up and its checks pass.'
      : 'BinderHub is up, but some of its checks fail.',
  };
}

/** JupyterHub answers `/hub/api/` with `{ version }`, without a token. */
async function checkHub(base: URL, deps: Deps) {
  const api = await getJson(new URL('hub/api/', base), deps);
  const version = (api.body as { version?: unknown } | undefined)?.version;
  if (api.status !== 200 || typeof version !== 'string') {
    return {
      ok: false,
      latencyMs: api.latencyMs,
      message: `The server answered ${api.status}, but not as a JupyterHub does. Check the URL.`,
    };
  }
  return {
    ok: true,
    latencyMs: api.latencyMs,
    versions: { jupyterhub: version },
    message: 'JupyterHub is up.',
  };
}

export async function checkComputeHub(
  target: ComputeHubTarget,
  deps: Deps = defaultDeps,
): Promise<ComputeHealth> {
  const checkedAt = new Date().toISOString();
  const base = await publicHttpsUrl(target.url, deps);
  if (typeof base === 'string') {
    return { ...target, ok: false, message: base, checkedAt };
  }
  try {
    const result =
      target.kind === 'JUPYTERHUB' ? await checkHub(base, deps) : await checkBinder(base, deps);
    return { ...target, ...result, checkedAt };
  } catch (error) {
    return { ...target, ok: false, message: unreachable(error), checkedAt };
  }
}
