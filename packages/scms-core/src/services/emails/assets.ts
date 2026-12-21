export const DEFAULT_EMAIL_ASSETS = 'https://cdn.curvenote.com/static/email';

// Email images live under `static/email/` on the deployment's own public CDN
// (`api.knownBucketInfoMap.cdn.cdn`), uploaded by hand.
export function emailAssetsUrl(cdn?: string): string {
  const base = cdn?.trim().replace(/\/+$/, '');
  return base ? `${base}/static/email` : DEFAULT_EMAIL_ASSETS;
}
