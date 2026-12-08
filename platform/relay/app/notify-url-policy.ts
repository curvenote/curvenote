import { relayConfig, type RelayAppConfig } from './relay-config.js';

type NotifyUrlCheck = { ok: true; url: URL } | { ok: false; reason: string };

function normalizeAllowlistPath(pathname: string): string {
  if (!pathname || pathname === '/') return '/';
  return pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

function pathMatchesPrefix(candidatePath: string, allowPath: string): boolean {
  if (allowPath === '/') return true;
  return candidatePath === allowPath || candidatePath.startsWith(`${allowPath}/`);
}

function parseAllowedBaseUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function isAllowedNotifyUrl(parsed: URL, allowlist: string[]): boolean {
  for (const item of allowlist) {
    const allowed = parseAllowedBaseUrl(item);
    if (!allowed) continue;
    if (allowed.protocol !== parsed.protocol) continue;
    if (allowed.hostname !== parsed.hostname) continue;
    if (allowed.port !== parsed.port) continue;
    if (
      !pathMatchesPrefix(
        normalizeAllowlistPath(parsed.pathname),
        normalizeAllowlistPath(allowed.pathname),
      )
    ) {
      continue;
    }
    return true;
  }
  return false;
}

/**
 * Startup check (app/server.ts and api/[[...route]].ts, after loadRelayConfig): one error when
 * notifyUrlAllowlist is missing or empty, since every notify_url is then refused. Returns
 * whether an allow-list is configured.
 */
export function logNotifyUrlAllowlistProblem(
  cfg: Pick<RelayAppConfig, 'notifyUrlAllowlist'> = relayConfig(),
  logError: (...args: unknown[]) => void = console.error,
): boolean {
  if (cfg.notifyUrlAllowlist && cfg.notifyUrlAllowlist.length > 0) return true;
  logError(
    '[relay] notifyUrlAllowlist is not configured: every notify_url is refused at upload (400) and no ingest webhook is forwarded',
  );
  return false;
}

export function validateNotifyUrl(notifyUrl: string): NotifyUrlCheck {
  let parsed: URL;
  try {
    parsed = new URL(notifyUrl);
  } catch {
    return { ok: false, reason: 'notify_url must be a valid absolute URL' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, reason: 'notify_url must use http or https' };
  }

  // Fails closed: with no allow-list the relay forwards to no one.
  const allowlist = relayConfig().notifyUrlAllowlist;
  if (!allowlist || allowlist.length === 0) {
    return { ok: false, reason: 'notify_url allowlist is not configured' };
  }
  if (!isAllowedNotifyUrl(parsed, allowlist)) {
    return { ok: false, reason: 'notify_url is not in the configured allowlist' };
  }

  return { ok: true, url: parsed };
}

/**
 * Upload check: when `fileUrlAllowlist` is configured, every file URL must match an entry
 * (same rule as notify_url). With none configured, file URLs are not vetted here.
 */
export function validateFileUrls(urls: string[]): { ok: true } | { ok: false; reason: string } {
  const allowlist = relayConfig().fileUrlAllowlist;
  if (!allowlist || allowlist.length === 0) return { ok: true };
  for (const raw of urls) {
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      return { ok: false, reason: 'files[].url must be a valid absolute URL' };
    }
    if (!isAllowedNotifyUrl(parsed, allowlist)) {
      return { ok: false, reason: 'files[].url is not in the configured allowlist' };
    }
  }
  return { ok: true };
}
