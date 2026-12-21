import { http } from '@curvenote/scms-server';
import { imageTypeOf } from './profile-photo';

const PICTURE_MAX_BYTES = 4 * 1024 * 1024;
const PICTURE_TIMEOUT_MS = 10_000;

type PictureRule = { field: string; host: string; sized?: (url: URL) => URL };

function googleAt512(url: URL): URL {
  const sized = new URL(url);
  sized.pathname = `${url.pathname.replace(/=s\d+(-c)?$/, '')}=s512-c`;
  return sized;
}

const PICTURE_RULES: Record<string, PictureRule> = {
  google: { field: 'photoURL', host: 'lh3.googleusercontent.com', sized: googleAt512 },
  github: { field: 'avatar_url', host: 'avatars.githubusercontent.com' },
  bluesky: { field: 'avatar', host: 'cdn.bsky.app' },
};

type LinkedPhotoAccount = { id: string; provider: string; urls: URL[] };

function pictureUrls(provider: string, profile: unknown): URL[] {
  const rule = PICTURE_RULES[provider];
  if (!rule || typeof profile !== 'object' || profile === null) {
    return [];
  }
  const stored = (profile as Record<string, unknown>)[rule.field];
  if (typeof stored !== 'string') {
    return [];
  }
  let url: URL;
  try {
    url = new URL(stored);
  } catch {
    return [];
  }
  if (url.protocol !== 'https:' || url.hostname !== rule.host) {
    return [];
  }
  if (url.username || url.password || url.port) {
    return [];
  }
  if (rule.sized) {
    const sized = rule.sized(url);
    if (sized.href === url.href) {
      return [sized];
    }
    return [sized, url];
  }
  return [url];
}

type LinkedAccountRow = { id: string; provider: string; pending: boolean; profile: unknown };

export function linkedPhotoAccounts(accounts: LinkedAccountRow[]): LinkedPhotoAccount[] {
  const offered: LinkedPhotoAccount[] = [];
  for (const account of accounts) {
    if (account.pending) {
      continue;
    }
    const urls = pictureUrls(account.provider, account.profile);
    if (urls.length > 0) {
      offered.push({ id: account.id, provider: account.provider, urls });
    }
  }
  return offered;
}

export type PhotoSource = { provider: string; savedAt: string };

export function findLinkedPhoto(
  accounts: LinkedAccountRow[],
  id: string | null,
): LinkedPhotoAccount | null {
  return linkedPhotoAccounts(accounts).find((item) => item.id === id) ?? null;
}

type Picture = { bytes: Uint8Array; type: 'image/webp' | 'image/png' | 'image/jpeg' };

type PictureResult = { ok: true; picture: Picture } | { ok: false; reason: string };

async function fetchOnce(url: URL, signal: AbortSignal): Promise<PictureResult> {
  try {
    const response = await fetch(url, { redirect: 'error', signal });
    if (!response.ok) {
      await http.discard(response);
      return { ok: false, reason: `Picture request failed with status ${response.status}` };
    }
    const bytes = await http.readBoundedBytes(response, PICTURE_MAX_BYTES);
    const type = imageTypeOf(bytes);
    if (!type) {
      return { ok: false, reason: 'Picture is not a WebP, PNG or JPEG image' };
    }
    return { ok: true, picture: { bytes, type } };
  } catch (error) {
    if (error instanceof http.BodyTooLargeError) {
      return { ok: false, reason: 'Picture is too large' };
    }
    return {
      ok: false,
      reason: `Picture request failed: ${error instanceof Error ? error.name : 'unknown error'}`,
    };
  }
}

export async function fetchPicture(urls: URL[]): Promise<PictureResult> {
  const signal = AbortSignal.timeout(PICTURE_TIMEOUT_MS);
  let result: PictureResult = { ok: false, reason: 'No picture link' };
  for (const url of urls) {
    result = await fetchOnce(url, signal);
    if (result.ok || signal.aborted) {
      return result;
    }
  }
  return result;
}
