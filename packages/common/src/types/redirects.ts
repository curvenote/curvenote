export type RedirectStatus = 301 | 302 | 307 | 308;

export type RedirectSpec = {
  /**
   * Site-relative path or absolute http(s) URL. May reference `:params` bound by the matching
   * pattern, plus `:path` (the request pathname without its leading slash).
   */
  to: string;
  /** Defaults to 302 — `$info` and `$notFound` targets can legitimately gain content later. */
  status?: RedirectStatus;
  /** Carry the incoming query string onto the destination. Defaults to `true`. */
  forward_query?: boolean;
};

export type RedirectTarget = string | RedirectSpec;

export type RedirectRule = RedirectSpec & {
  /** `/about`, `/tags/:tag`, or `/docs/*` (which also matches `/docs`, binding `:splat`). */
  from: string;
};

/** Redirects keyed by reserved page groups, plus an ordered explicit rule list. */
export type ThemeRedirectsConfig = {
  /** Ordered, first match wins. Evaluated before the reserved keys below. */
  rules?: RedirectRule[];
  /** The site index (`/`). Mirrors `design.$landing`. */
  $landing?: RedirectTarget;
  /** Every single-segment info page (`/:info`). Binds `:slug`. */
  $info?: RedirectTarget;
  /** Anything that would otherwise 404 — an unmatched route or missing content. */
  $notFound?: RedirectTarget;
};
