import fs from 'node:fs';
import path from 'node:path';

/** The `latest` branch of the Curvenote theme, which is the default site template. */
export const DEFAULT_SITE_TEMPLATE_URL =
  'https://github.com/curvenote-themes/curvenote/archive/refs/heads/latest.zip';

/** What `curvenote init` writes into `site.template`. It resolves to the default template. */
export const DEFAULT_SITE_TEMPLATE_NAME = 'curvenote@latest';

/** Hosts a site template may be downloaded from. */
export const ALLOWED_TEMPLATE_HOSTS = ['github.com'];

/** The one named theme: `curvenote` and `curvenote@latest` are the default, `curvenote@<ref>` a ref. */
const THEME_NAME = 'curvenote';
const THEME_OWNER = 'curvenote-themes';
const THEME_REPO = 'curvenote';

const TEMPLATE_YML = 'template.yml';
const OWNER = '[A-Za-z0-9-]+';
const REPO = '[A-Za-z0-9_.-]+?';
const REF = '[A-Za-z0-9._/+-]+';
// owner/repo with an optional `.git` suffix and an optional `@<ref>` suffix (tag, branch or commit)
const REPO_REF = new RegExp(`^(${REPO})(?:\\.git)?(?:@(${REF}))?$`);
const SSH_REF = new RegExp(`^git@github\\.com:(${OWNER})/(${REPO})(?:\\.git)?(?:@(${REF}))?$`);
const OWNER_REGEX = new RegExp(`^${OWNER}$`);
const THEME_REF = new RegExp(`^${THEME_NAME}(?:@(${REF}))?$`);

export type SiteTemplateStatus = 'missing' | 'kept' | 'named' | 'converted' | 'rejected';

export type ResolvedSiteTemplate = {
  /** The template to use: always a local path or an `https://github.com` zip URL */
  template: string;
  /**
   * - `missing`: nothing was given, the default is used
   * - `kept`: the value is used as written
   * - `named`: the `curvenote` theme name, which is valid as written and resolved when used
   * - `converted`: a GitHub repository reference was turned into its zip URL
   * - `rejected`: the value is not allowed, the default is used
   */
  status: SiteTemplateStatus;
  /** Why the value was rejected, only set when `status` is `rejected` */
  reason?: string;
};

function isLocalTemplate(value: string, cwd?: string) {
  const resolved = cwd ? path.resolve(cwd, value) : value;
  if (!fs.existsSync(resolved)) return false;
  if (fs.lstatSync(resolved).isDirectory()) {
    return fs.existsSync(path.join(resolved, TEMPLATE_YML));
  }
  return path.basename(resolved) === TEMPLATE_YML;
}

/**
 * The zip of a ref, which GitHub resolves as a tag, branch or commit. Without a ref it is the
 * `main` branch. A release page link is a tag for sure, so it asks for `tags/<tag>` explicitly.
 */
function zipUrl(owner: string, repo: string, ref?: string, kind?: 'tags') {
  const archive = kind ? `refs/${kind}/${ref}` : (ref ?? 'refs/heads/main');
  return `https://github.com/${owner}/${repo}/archive/${archive}.zip`;
}

function validRef(ref?: string) {
  return !ref || (!ref.includes('..') && !ref.startsWith('/') && !ref.endsWith('/'));
}

function fromSsh(value: string) {
  const match = value.match(SSH_REF);
  if (!match || !validRef(match[3])) return undefined;
  return zipUrl(match[1], match[2], match[3]);
}

function fromUrl(value: string): { template: string; converted: boolean } | undefined {
  let url: URL;
  try {
    url = new URL(/^github\.com\//i.test(value) ? `https://${value}` : value);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'https:' || !ALLOWED_TEMPLATE_HOSTS.includes(url.hostname)) return undefined;
  if (url.username || url.password || url.port || url.search || url.hash) return undefined;
  const segments = url.pathname.split('/').filter(Boolean);
  const [owner, repoPart, ...rest] = segments;
  if (!owner || !repoPart || !OWNER_REGEX.test(owner)) return undefined;
  const last = segments[segments.length - 1];
  if (last.toLowerCase().endsWith('.zip')) {
    return { template: `https://github.com/${segments.join('/')}`, converted: false };
  }
  // `repo`, `repo.git`, `repo@ref` and `repo@ref/with/slashes`
  const repoRef = segments.slice(1).join('/').match(REPO_REF);
  if (repoRef) {
    if (!validRef(repoRef[2])) return undefined;
    return { template: zipUrl(owner, repoRef[1], repoRef[2]), converted: true };
  }
  if (rest[0] === 'releases' && rest[1] === 'tag' && rest.length > 2) {
    let tag: string;
    try {
      tag = decodeURIComponent(rest.slice(2).join('/'));
    } catch {
      return undefined;
    }
    const repo = repoPart.match(REPO_REF);
    if (!repo || repoPart.includes('@') || !new RegExp(`^${REF}$`).test(tag) || !validRef(tag)) {
      return undefined;
    }
    return { template: zipUrl(owner, repo[1], tag, 'tags'), converted: true };
  }
  return undefined;
}

/**
 * Decide which site template to use for a `site.template` value or `--template` flag.
 *
 * Accepted values are a local folder (or `template.yml`) that exists, the name `curvenote` (the
 * default template) or `curvenote@<ref>`, a `https://github.com` zip archive, or a GitHub
 * repository reference, which is turned into the zip of its `main` branch, or of a tag, branch or
 * commit when `@<ref>` is appended. Everything else gets the default template.
 *
 * @param cwd resolve local paths from here instead of the current directory
 */
export function resolveSiteTemplate(value: unknown, opts?: { cwd?: string }): ResolvedSiteTemplate {
  const missing = (): ResolvedSiteTemplate => ({
    template: DEFAULT_SITE_TEMPLATE_URL,
    status: 'missing',
  });
  const rejected = (reason: string): ResolvedSiteTemplate => ({
    template: DEFAULT_SITE_TEMPLATE_URL,
    status: 'rejected',
    reason,
  });
  if (value == null) return missing();
  if (typeof value !== 'string') return rejected('it is not a string');
  const input = value.trim();
  if (!input) return missing();
  if (isLocalTemplate(input, opts?.cwd)) return { template: input, status: 'kept' };
  const theme = input.match(THEME_REF);
  if (theme && validRef(theme[1])) {
    // `latest` is the branch of that name, the same zip as the bare name, so they share a download
    const ref = theme[1];
    const template =
      !ref || ref === 'latest' ? DEFAULT_SITE_TEMPLATE_URL : zipUrl(THEME_OWNER, THEME_REPO, ref);
    return { template, status: 'named' };
  }
  const ssh = fromSsh(input);
  if (ssh) return { template: ssh, status: 'converted' };
  const url = fromUrl(input);
  if (url) return { template: url.template, status: url.converted ? 'converted' : 'kept' };
  return rejected(`use "${THEME_NAME}", a local folder or a github.com archive URL`);
}

/**
 * One-line warning for a rejected template.
 * `source` is `site.template` or `--template`, `fallback` says what is used instead.
 */
export function rejectedTemplateMessage(
  source: string,
  value: unknown,
  reason?: string,
  fallback = 'the default template',
) {
  return `Ignoring ${source} "${String(value)}": ${reason ?? 'it is not allowed'}. Using ${fallback}.`;
}
