/**
 * Crossref HTTP plumbing shared by every call, plus the prefix lookup. HTTP only, no business
 * logic. Never log or persist response headers, and never put credentials in error messages.
 */
import { z } from 'zod';
import { fetchFailureName } from '../fetchFailure.js';
import { PREFIX_RE } from './prefix.js';

const PREFIXES_API = 'https://api.crossref.org/prefixes';
const TIMEOUT_MS = 10_000;
const TEST_HOST = 'https://test.crossref.org';
const TEST_HOSTNAME = new URL(TEST_HOST).hostname;

const CredentialsSchema = z
  .object({
    host: z.httpUrl().transform((host) => host.replace(/\/$/, '')),
    /** Production deployments never set this; the test host is refused without it. */
    allowTestHost: z.boolean().optional(),
    depositorEmail: z.email(),
    password: z.string().min(1),
    /** Curvenote's own prefix: used by CURVENOTE_PREFIX sites and refused on CUSTOM_PREFIX ones. */
    prefix: z.string().regex(PREFIX_RE),
    /** Curvenote's own role: used by CURVENOTE_PREFIX sites and as the control login on a 401. */
    role: z.string().min(1),
    /** Landing page base the deposited DOIs resolve to: `<resourceUrlBase>/<doi>`. */
    resourceUrlBase: z.httpUrl().transform((url) => url.replace(/\/$/, '')),
  })
  .superRefine((value, ctx) => {
    // `host` may still be the raw, unparseable input here when it already failed its own
    // z.httpUrl() check; that failure is reported on its own path, so this check just skips it.
    let hostname: string;
    try {
      hostname = new URL(value.host).hostname;
    } catch {
      return;
    }
    if (hostname === TEST_HOSTNAME && !value.allowTestHost) {
      ctx.addIssue({
        code: 'custom',
        path: ['host'],
        message: 'test.crossref.org needs allowTestHost: true',
      });
    }
  });

const PrefixResponseSchema = z.object({
  message: z.object({ name: z.string().min(1), member: z.string().min(1) }),
});

export type CrossrefCredentials = z.output<typeof CredentialsSchema>;
export type FetchOpts = { fetch?: typeof fetch };
type LookupOpts = FetchOpts & { contactEmail?: string };

/** `status` is undefined when no response arrived (timeout or network failure). */
export class CrossrefError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'CrossrefError';
  }
}

type CrossrefRequest = {
  /** Names the call in error messages, e.g. "Crossref deposit". */
  label: string;
  url: string;
  init?: RequestInit;
  timeoutMs: number;
  /** Non-2xx statuses the caller answers itself; any other one throws. */
  expect?: number[];
};

/**
 * Every Crossref request goes out through here. A request that never got an answer is reported
 * by `fetchFailureName` only: the request carries the password, and the original error can repeat
 * the URL or the body.
 */
export async function crossrefFetch(req: CrossrefRequest, opts?: FetchOpts): Promise<Response> {
  const doFetch = opts?.fetch ?? fetch;
  let resp: Response;
  try {
    resp = await doFetch(req.url, { ...req.init, signal: AbortSignal.timeout(req.timeoutMs) });
  } catch (e) {
    throw new CrossrefError(`${req.label} request failed: ${fetchFailureName(e)}`);
  }
  if (!resp.ok && !req.expect?.includes(resp.status)) {
    throw new CrossrefError(`${req.label} answered ${resp.status}`, resp.status);
  }
  return resp;
}

export async function crossrefText(resp: Response, label: string): Promise<string> {
  try {
    return await resp.text();
  } catch {
    throw new CrossrefError(`${label} returned an unreadable body`, resp.status);
  }
}

export async function lookupPrefix(prefix: string, opts?: LookupOpts) {
  const resp = await crossrefFetch(
    {
      label: 'Crossref prefix lookup',
      url: `${PREFIXES_API}/${encodeURIComponent(prefix)}`,
      // api.crossref.org asks polite clients to identify themselves with a contact address.
      init: opts?.contactEmail
        ? { headers: { 'User-Agent': `Curvenote-SCMS (mailto:${opts.contactEmail})` } }
        : undefined,
      timeoutMs: TIMEOUT_MS,
      expect: [404],
    },
    opts,
  );
  if (resp.status === 404) {
    return null;
  }
  let json: unknown;
  try {
    json = await resp.json();
  } catch {
    throw new CrossrefError('Crossref prefix lookup returned an unexpected body', resp.status);
  }
  const parsed = PrefixResponseSchema.safeParse(json);
  if (!parsed.success) {
    throw new CrossrefError('Crossref prefix lookup returned an unexpected body', resp.status);
  }
  const { name, member } = parsed.data.message;
  return { prefix, ownerName: name, memberUrl: member };
}

export const CROSSREF_CONFIG_PATH = 'app.extensions.sites.crossref';

/** Errors name the invalid fields only; zod issues never carry the input, so no password leaks. */
export function crossrefCredentialsFromConfig(config: AppConfig): CrossrefCredentials {
  const parsed = CredentialsSchema.safeParse(config.app?.extensions?.sites?.crossref);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => {
      const field = [CROSSREF_CONFIG_PATH, ...issue.path].join('.');
      return issue.code === 'custom' ? `${field} (${issue.message})` : field;
    });
    throw new Error(`Crossref config is missing or invalid: ${fields.join(', ')}`);
  }
  return parsed.data;
}
