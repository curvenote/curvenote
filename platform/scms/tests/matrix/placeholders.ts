/**
 * Machine placeholders in the persona sweep's YAML suites. Pure: parsing and resolving
 * only. tests/e2e/machinePrincipals.ts seeds the jobs and tests/matrix/machineTokens.ts mints the
 * tokens they stand for.
 *
 *   ${JOB_TOKEN:<TYPE>[:<variant>]}         scoped job token (variants below, not wrong-aud)
 *   ${LEGACY_HANDSHAKE:<TYPE>[:<variant>]}  legacy job handshake (every variant but revoked)
 *   ${CRON_TOKEN:<METHOD>:<path>}           scoped cron token
 *   ${LEGACY_CRON_TOKEN:<METHOD>:<path>}    legacy endpoint-scoped handshake
 *   ${QUEUE_STAMP:<TYPE>}                   queue stamp for the own job
 *   ${IDENTITY_TOKEN:<variant>}             Google-shaped worker identity token:
 *                                           own, wrong-aud, other-email, other-key, expired,
 *                                           unverified
 *   ${JOB_ID:<TYPE>[:own|other-job|finished-job|revoked]}, ${WORK_ID:<TYPE>[:other-job]},
 *   ${WORK_VERSION_ID:<TYPE>[:other-job]}, ${CDN:<TYPE>[:other-job]}, ${CDN_KEY:<TYPE>[:other-job]},
 *   ${SITE_NAME:<TYPE>}, ${SUBMISSION_ID:<TYPE>}   ids for urls and bodies (CDN and CDN_KEY: the
 *   linked work version's storage; other-job: the other job's own work version)
 *   ${EXCHANGE_NONCE:<TYPE>[:own|other-job|finished-job|revoked]}   the seeded job's dispatch nonce
 *   (the token exchange body's `nonce`; the fixture stores its hash in `token_details`)
 *   ${RUN_ID:<TYPE>[:other-job]}   the check run on the job's linked work version (other-job: the other job's run, on its own work version)
 *
 * Variants: own (default), other-job, expired, finished-job, wrong-aud (legacy only), other-key,
 * revoked (job token only: a version 1 token for a job whose token_version is 2).
 * `${TOKEN}`, `${PENDING_TOKEN}`, `${DISABLED_TOKEN}` and `${API_TOKEN}` are the sweep's user
 * placeholders and are not machine placeholders.
 */

export type TokenVariant =
  'own' | 'other-job' | 'expired' | 'finished-job' | 'wrong-aud' | 'other-key' | 'revoked';
export type IdField =
  | 'JOB_ID'
  | 'WORK_ID'
  | 'WORK_VERSION_ID'
  | 'CDN'
  | 'CDN_KEY'
  | 'SITE_NAME'
  | 'SUBMISSION_ID'
  | 'EXCHANGE_NONCE'
  | 'RUN_ID';
export type JobIdVariant = 'own' | 'other-job' | 'finished-job' | 'revoked';
/** Which worker identity token, from the test identity issuer. */
export type IdentityVariant =
  'own' | 'wrong-aud' | 'other-email' | 'other-key' | 'expired' | 'unverified';

type JobTokenPlaceholder<K> = { kind: K; jobType: string; variant: TokenVariant };
type CronPlaceholder<K> = { kind: K; method: string; path: string };

/** Each parsed placeholder keeps its exact `text`, the key its value is looked up by. */
export type MachinePlaceholder = { text: string } & (
  | JobTokenPlaceholder<'job-token'>
  | JobTokenPlaceholder<'legacy-handshake'>
  | CronPlaceholder<'cron-token'>
  | CronPlaceholder<'legacy-cron-token'>
  | { kind: 'queue-stamp'; jobType: string }
  | { kind: 'identity-token'; variant: IdentityVariant }
  | { kind: 'id'; field: IdField; jobType: string; variant: JobIdVariant }
);

export const USER_PLACEHOLDERS = ['${TOKEN}', '${PENDING_TOKEN}', '${DISABLED_TOKEN}'] as const;

/**
 * The suite user's API token, as Settings › Tokens mints it (with its `UserToken` row), for
 * `POST /v1/login`. The other user placeholders are a session token, which `/v1/login` refuses.
 */
export const API_TOKEN_PLACEHOLDER = '${API_TOKEN}';

const TOKEN_VARIANTS: readonly TokenVariant[] = [
  'own',
  'other-job',
  'expired',
  'finished-job',
  'wrong-aud',
  'other-key',
  'revoked',
];
const JOB_ID_VARIANTS: readonly JobIdVariant[] = ['own', 'other-job', 'finished-job', 'revoked'];
const IDENTITY_VARIANTS: readonly IdentityVariant[] = [
  'own',
  'wrong-aud',
  'other-email',
  'other-key',
  'expired',
  'unverified',
];
const ID_FIELDS: readonly IdField[] = [
  'JOB_ID',
  'EXCHANGE_NONCE',
  'WORK_ID',
  'WORK_VERSION_ID',
  'CDN',
  'CDN_KEY',
  'SITE_NAME',
  'SUBMISSION_ID',
  'RUN_ID',
];
/** The id fields of the linked work version: the own job's, or with other-job the other job's. */
const WORK_FIELDS: readonly IdField[] = ['WORK_ID', 'WORK_VERSION_ID', 'CDN', 'CDN_KEY', 'RUN_ID'];
const METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'];
const JOB_TYPE = /^[A-Z][A-Z0-9_]*$/;

/** `${NAME:args}`: every placeholder with an argument. `${TOKEN}` and friends have none. */
const PLACEHOLDER = /\$\{([A-Z][A-Z0-9_]*):([^}]*)\}/g;

function jobType(text: string, value: string | undefined): string {
  if (!value || !JOB_TYPE.test(value)) {
    throw new Error(
      `${text}: "${value ?? ''}" is not a job type (upper case, e.g. CONVERTER_TASK)`,
    );
  }
  return value;
}

function oneOf<T extends string>(text: string, value: string | undefined, allowed: readonly T[]) {
  const variant = (value ?? 'own') as T;
  if (!allowed.includes(variant)) {
    throw new Error(`${text}: unknown variant "${value}" (one of ${allowed.join(', ')})`);
  }
  return variant;
}

function noMore(text: string, rest: string[]) {
  if (rest.length > 0) throw new Error(`${text}: unexpected ":${rest.join(':')}"`);
}

function parseOne(text: string, name: string, args: string): MachinePlaceholder {
  switch (name) {
    case 'JOB_TOKEN':
    case 'LEGACY_HANDSHAKE': {
      const [type, variant, ...rest] = args.split(':');
      noMore(text, rest);
      const parsed = oneOf(text, variant, TOKEN_VARIANTS);
      if (name === 'JOB_TOKEN' && parsed === 'wrong-aud') {
        throw new Error(`${text}: wrong-aud is for a legacy handshake only`);
      }
      if (name === 'LEGACY_HANDSHAKE' && parsed === 'revoked') {
        throw new Error(`${text}: revoked is for a job token only (a handshake has no version)`);
      }
      const token = { text, jobType: jobType(text, type), variant: parsed };
      return name === 'JOB_TOKEN'
        ? { ...token, kind: 'job-token' }
        : { ...token, kind: 'legacy-handshake' };
    }
    case 'CRON_TOKEN':
    case 'LEGACY_CRON_TOKEN': {
      const colon = args.indexOf(':');
      if (colon < 0) throw new Error(`${text}: expected <METHOD>:<path>`);
      const method = args.slice(0, colon);
      const path = args.slice(colon + 1);
      if (!METHODS.includes(method)) {
        throw new Error(`${text}: unknown method "${method}" (one of ${METHODS.join(', ')})`);
      }
      if (!path.startsWith('/')) throw new Error(`${text}: the path must start with /`);
      return name === 'CRON_TOKEN'
        ? { text, kind: 'cron-token', method, path }
        : { text, kind: 'legacy-cron-token', method, path };
    }
    case 'IDENTITY_TOKEN': {
      const [variant, ...rest] = args.split(':');
      noMore(text, rest);
      return { text, kind: 'identity-token', variant: oneOf(text, variant, IDENTITY_VARIANTS) };
    }
    case 'QUEUE_STAMP': {
      const [type, ...rest] = args.split(':');
      noMore(text, rest);
      return { text, kind: 'queue-stamp', jobType: jobType(text, type) };
    }
    default: {
      if (!ID_FIELDS.includes(name as IdField)) {
        throw new Error(`${text}: unknown placeholder ${name}`);
      }
      const [type, variant, ...rest] = args.split(':');
      noMore(text, rest);
      return {
        text,
        kind: 'id',
        field: name as IdField,
        jobType: jobType(text, type),
        variant: oneOf(
          text,
          variant,
          name === 'JOB_ID' || name === 'EXCHANGE_NONCE'
            ? JOB_ID_VARIANTS
            : WORK_FIELDS.includes(name as IdField)
              ? (['own', 'other-job'] as const)
              : (['own'] as const),
        ),
      };
    }
  }
}

/** Every machine placeholder in a string, in order. Throws on an unknown kind, variant or field. */
export function parseMachinePlaceholders(text: string): MachinePlaceholder[] {
  const found: MachinePlaceholder[] = [];
  const pattern = new RegExp(PLACEHOLDER.source, 'g');
  for (let m = pattern.exec(text); m; m = pattern.exec(text))
    found.push(parseOne(m[0], m[1], m[2]));
  return found;
}

/** Whether the string holds one of the sweep's user placeholders. */
export function hasUserPlaceholder(text: string | undefined): boolean {
  return (
    !!text && [...USER_PLACEHOLDERS, API_TOKEN_PLACEHOLDER].some((user) => text.includes(user))
  );
}

function strings(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const item of value) strings(item, out);
  else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) strings(item, out);
  }
  return out;
}

/** Every machine placeholder in every string of every suite, once per text. */
export function placeholdersInSuites(files: { data: unknown }[]): MachinePlaceholder[] {
  const byText = new Map<string, MachinePlaceholder>();
  for (const file of files) {
    for (const text of strings(file.data)) {
      for (const placeholder of parseMachinePlaceholders(text)) {
        if (!byText.has(placeholder.text)) byText.set(placeholder.text, placeholder);
      }
    }
  }
  return [...byText.values()];
}

/** Replaces every machine placeholder by its value (key = the placeholder text). Throws on one with no value. */
export function resolvePlaceholders(text: string, values: ReadonlyMap<string, string>): string {
  return text.replace(PLACEHOLDER, (whole) => {
    const value = values.get(whole);
    if (value === undefined) throw new Error(`No value for ${whole}`);
    return value;
  });
}

/** Throws when a `${JOB_TOKEN:<TYPE>}` names a type with no token profile. */
export function assertJobTokenProfiles(
  placeholders: MachinePlaceholder[],
  profileTypes: ReadonlySet<string>,
): void {
  const missing = [
    ...new Set(
      placeholders
        .filter((p) => p.kind === 'job-token' && !profileTypes.has(p.jobType))
        .map((p) => (p as { jobType: string }).jobType),
    ),
  ];
  if (missing.length > 0) {
    throw new Error(
      `\${JOB_TOKEN:<TYPE>} names a job type with no token profile: ${missing.join(', ')}`,
    );
  }
}
