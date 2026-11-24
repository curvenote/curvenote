/**
 * The access diff: for every user in a database, each check where today's scope helpers
 * and `authorize()` disagree, with the shadow's reason. Read-only: users are read in batches, each
 * batch in its own transaction that starts with `SET TRANSACTION READ ONLY`, read through a client
 * that exposes only model reads (never the transaction client itself), so a write is refused
 * before it reaches the database. Rows hold user ids and system roles, never an email or a name.
 *
 * It lives beside the helpers rather than in `authz/`, because it calls the real helpers and
 * `authz/` never imports them. The CLI is scripts/auth/access-diff.mts.
 */
import type { Prisma, PrismaClient, SiteRole, SystemRole } from '@curvenote/scms-db';
import { app, flattenScopeTree, job, site, system, work } from '@curvenote/scms-core/server';
import type { UserWithRolesDBO } from './db.types.js';
import { decide } from './authz/authorize.js';
import { principalForUser } from './authz/principal.server.js';
import {
  needForUserHasScope,
  needForUserHasSiteScope,
  needForUserHasWorkScope,
} from './authz/legacyNeeds.server.js';
import {
  classifyDisagreement,
  withoutAuthzShadow,
  type AuthzShadowReason,
} from './authz/shadow.server.js';
import { allowedSystemRoleScopes } from './authz/systemScopes.server.js';
import type { Need, PrincipalUser } from './authz/types.js';
import { getDefaultSystemRoleScopes, processScopes } from './roles.server.js';
import { userHasScope, userHasSiteScope, userHasWorkScope } from './scopes.helpers.server.js';

export type AccessCheck =
  | { helper: 'userHasSiteScope'; scope: string; siteId: string }
  | { helper: 'userHasScope'; scope: string; siteName?: string }
  | { helper: 'userHasWorkScope'; scope: string; workId?: string };

export type AccessDiffRow = {
  user_id: string;
  system_role: string;
  check: AccessCheck;
  legacy: boolean;
  authorize: boolean;
  reason: AuthzShadowReason;
};

/** The client a run reads with: the transaction's, with every write refused. */
export type ReadOnlyClient = Prisma.TransactionClient;

export type AccessDiffOptions = {
  userIds?: string[];
  /** Site checks only on the sites with these names (all sites when absent). An unknown name throws. */
  sites?: string[];
  /** Users read and diffed per read-only transaction. Default 200. */
  batchSize?: number;
  /** Other works each user's work scopes are checked on, the first N by id. Default 3. */
  workSample?: number;
  extraScopes?: string[];
  /** The submissions service account (`api.submissionsServiceAccount.id`): its bypass reads `service_account`. */
  serviceAccountId?: string;
};

/** Test-only hooks (`runAccessDiffWithHooks` in `@curvenote/scms-server/testing`). */
export type AccessDiffHooks = {
  /** Runs inside each transaction, after `SET TRANSACTION READ ONLY`, before any read. */
  onTransaction?: (tx: ReadOnlyClient, raw: unknown) => Promise<unknown>;
};

export type AccessDiffSummary = {
  users: number;
  checks: number;
  differences: number;
  byReason: Record<AuthzShadowReason, number>;
  bySystemRole: Record<string, Record<AuthzShadowReason, number>>;
};

export type AccessDiffUser = PrincipalUser & {
  site_roles: { site_id: string; role: SiteRole; site: { id: string; name: string } }[];
};

/** A write (or raw SQL, or a nested transaction) attempted during an access diff run. */
export class AccessDiffWriteRefused extends Error {
  constructor(what: string) {
    super(`The access diff only reads: ${what} refused`);
    this.name = 'AccessDiffWriteRefused';
  }
}

const REASONS: readonly AuthzShadowReason[] = [
  'admin_bypass',
  'service_account',
  'system_role_all_grant',
  'custom_role_all_grant',
  'anon_role_grant', // only an anonymous principal, so never a user's row here
  'unexplained',
];
const READ_METHODS = new Set([
  'findMany',
  'findFirst',
  'findFirstOrThrow',
  'findUnique',
  'findUniqueOrThrow',
  'count',
  'aggregate',
  'groupBy',
]);
const DEFAULT_BATCH_SIZE = 200;
const DEFAULT_WORK_SAMPLE = 3;
/** One transaction holds one batch of users. */
const TRANSACTION_TIMEOUT_MS = 5 * 60_000;

/** As getUserById loads a user (context.server.ts). */
const USER_INCLUDE = {
  site_roles: { include: { site: { select: { id: true, name: true, title: true } } } },
  work_roles: true,
  linkedAccounts: true,
  roles: { include: { role: true } },
} as const;

function refused(what: string) {
  return () => {
    throw new AccessDiffWriteRefused(what);
  };
}

/** A model delegate name: lowercase first letter, no `$` or `_` internals. */
const MODEL_NAME = /^[a-z][A-Za-z0-9]*$/;

/**
 * Traps for a proxy over an empty, prototype-less object: no own keys, no descriptors, no `in`, no
 * prototype, so nothing but `get` can be asked of it, and the client behind it is never reached.
 */
const OPAQUE = {
  getOwnPropertyDescriptor: () => undefined,
  ownKeys: () => [],
  has: () => false,
  getPrototypeOf: () => null,
  defineProperty: () => false,
  set: () => false,
  deleteProperty: () => false,
  setPrototypeOf: () => false,
} as const;

/** One model's reads, each calling the transaction client's own method; any other method throws. */
function readOnlyModel(client: Record<string, unknown>, name: string) {
  return new Proxy(Object.create(null) as object, {
    ...OPAQUE,
    get(_target, method) {
      if (typeof method !== 'string') return undefined;
      if (!READ_METHODS.has(method)) return refused(`${name}.${method}`);
      return (...args: unknown[]) => {
        const delegate = client[name] as Record<string, (...a: unknown[]) => unknown>;
        return delegate[method](...args);
      };
    },
  });
}

/**
 * The client a run reads with: only model reads (`tx.user.findMany(...)`); `$` methods throw, and
 * every other property (the client's internals) is undefined.
 */
function readOnlyClient(client: object): ReadOnlyClient {
  const raw = client as Record<string, unknown>;
  const models = new Map<string, object>();
  return new Proxy(Object.create(null) as object, {
    ...OPAQUE,
    get(_target, prop) {
      if (typeof prop !== 'string') return undefined;
      if (prop.startsWith('$')) return refused(prop);
      if (!MODEL_NAME.test(prop) || prop === 'constructor') return undefined;
      const delegate = raw[prop];
      if (!delegate || typeof delegate !== 'object') return undefined;
      let model = models.get(prop);
      if (!model) {
        model = readOnlyModel(raw, prop);
        models.set(prop, model);
      }
      return model;
    },
  }) as ReadOnlyClient;
}

function emptyReasons(): Record<AuthzShadowReason, number> {
  return Object.fromEntries(REASONS.map((reason) => [reason, 0])) as Record<
    AuthzShadowReason,
    number
  >;
}

/**
 * Site checks: every site × every site scope, through userHasSiteScope (id) and userHasScope
 * (name). Work checks: the given works × every work.id scope. Platform checks: system, app, job,
 * work:create, work:list and extraScopes through userHasScope.
 */
export function enumerateChecks(input: {
  sites: { id: string; name: string }[];
  works: { id: string }[];
  extraScopes?: string[];
}): AccessCheck[] {
  const checks: AccessCheck[] = [];
  for (const s of input.sites) {
    for (const scope of flattenScopeTree(site)) {
      checks.push({ helper: 'userHasSiteScope', scope, siteId: s.id });
      checks.push({ helper: 'userHasScope', scope, siteName: s.name });
    }
  }
  for (const w of input.works) {
    for (const scope of flattenScopeTree(work.id)) {
      checks.push({ helper: 'userHasWorkScope', scope, workId: w.id });
    }
  }
  const platform = new Set([
    ...flattenScopeTree({ system, app, job }),
    work.create,
    work.list,
    ...(input.extraScopes ?? []),
  ]);
  for (const scope of platform) checks.push({ helper: 'userHasScope', scope });
  return checks;
}

/** Calls the real helpers for `legacy` and decide(principalForUser(user)) for `authorize`. Never emits shadow records. */
export function diffUserAccess(
  user: AccessDiffUser,
  checks: AccessCheck[],
  opts: { serviceAccountId?: string } = {},
): AccessDiffRow[] {
  const helperUser = user as unknown as UserWithRolesDBO;
  return withoutAuthzShadow(() => {
    const principal = principalForUser(user);
    const rows: AccessDiffRow[] = [];
    for (const check of checks) {
      let legacy: boolean;
      let need: Need;
      switch (check.helper) {
        case 'userHasSiteScope':
          legacy = userHasSiteScope(helperUser, check.scope, check.siteId);
          need = needForUserHasSiteScope(check.scope, check.siteId);
          break;
        case 'userHasScope':
          legacy = userHasScope(helperUser, check.scope, check.siteName);
          need = needForUserHasScope(user, check.scope, check.siteName);
          break;
        case 'userHasWorkScope':
          legacy = userHasWorkScope(helperUser, check.scope, check.workId);
          need = needForUserHasWorkScope(check.scope, check.workId);
          break;
      }
      const decision = decide(principal, need.scope, need.resource);
      if (decision.allowed === legacy) continue;
      rows.push({
        user_id: user.id,
        system_role: String(user.system_role),
        check,
        legacy,
        authorize: decision.allowed,
        reason: classifyDisagreement(user, need, legacy, decision, {
          serviceAccountId: opts.serviceAccountId,
        }),
      });
    }
    return rows;
  });
}

/**
 * Users in batches of `batchSize` (default 200) by id, each batch in its own read-only transaction
 * (`SET TRANSACTION READ ONLY` first), loaded with the includes getUserById uses and system_scopes
 * from SystemRoleScope as getUserById sets them. The sites, the sampled works and the system role
 * scopes are read again in each batch's transaction. With `sites`, site checks cover only those.
 */
export function runAccessDiff(
  prisma: PrismaClient,
  opts: AccessDiffOptions,
  onRow: (row: AccessDiffRow) => void,
): Promise<AccessDiffSummary> {
  return runAccessDiffInternal(prisma, opts, onRow, {});
}

/** `runAccessDiff` with test-only hooks; not exported from the package (only from its testing entry). */
export async function runAccessDiffInternal(
  prisma: PrismaClient,
  opts: AccessDiffOptions,
  onRow: (row: AccessDiffRow) => void,
  hooks: AccessDiffHooks,
): Promise<AccessDiffSummary> {
  const batchSize = opts.batchSize ?? DEFAULT_BATCH_SIZE;
  if (!Number.isInteger(batchSize) || batchSize < 1) {
    throw new Error('batchSize must be a whole number, 1 or more');
  }
  const summary: AccessDiffSummary = {
    users: 0,
    checks: 0,
    differences: 0,
    byReason: emptyReasons(),
    bySystemRole: {},
  };
  let after: string | undefined;
  for (;;) {
    const read = await prisma.$transaction(
      async (raw) => {
        await raw.$executeRawUnsafe('SET TRANSACTION READ ONLY');
        const tx = readOnlyClient(raw);
        if (hooks.onTransaction) await hooks.onTransaction(tx, raw);
        return diffBatch(tx, opts, after, batchSize, summary, onRow);
      },
      { timeout: TRANSACTION_TIMEOUT_MS, maxWait: 60_000 },
    );
    if (read.count < batchSize) break;
    after = read.last;
  }
  return summary;
}

/** One batch: the next `batchSize` users after `after`, diffed into `summary`. */
async function diffBatch(
  tx: ReadOnlyClient,
  opts: AccessDiffOptions,
  after: string | undefined,
  batchSize: number,
  summary: AccessDiffSummary,
  onRow: (row: AccessDiffRow) => void,
): Promise<{ count: number; last?: string }> {
  const sites = await tx.site.findMany({
    ...(opts.sites ? { where: { name: { in: opts.sites } } } : {}),
    select: { id: true, name: true },
    orderBy: { id: 'asc' },
  });
  if (opts.sites) {
    const found = new Set(sites.map((s) => s.name));
    const missing = opts.sites.filter((name) => !found.has(name));
    if (missing.length > 0) throw new Error(`Unknown site: ${missing.join(', ')}`);
  }
  const sample = await tx.work.findMany({
    select: { id: true },
    orderBy: { id: 'asc' },
    take: opts.workSample ?? DEFAULT_WORK_SAMPLE,
  });
  const roleRows = await tx.systemRoleScope.findMany({ select: { role: true, scopes: true } });
  const roleScopes = new Map(roleRows.map((row) => [row.role, processScopes(row.scopes)]));
  const systemScopes = (role: SystemRole) =>
    allowedSystemRoleScopes(role, roleScopes.get(role) ?? getDefaultSystemRoleScopes(role));

  const idFilter = {
    ...(opts.userIds ? { in: opts.userIds } : {}),
    ...(after ? { gt: after } : {}),
  };
  const page = await tx.user.findMany({
    where: Object.keys(idFilter).length > 0 ? { id: idFilter } : {},
    include: USER_INCLUDE,
    orderBy: { id: 'asc' },
    take: batchSize,
  });
  for (const row of page) {
    const user: AccessDiffUser = { ...row, system_scopes: systemScopes(row.system_role) };
    const works = [
      ...new Set([...row.work_roles.map((r) => r.work_id), ...sample.map((w) => w.id)]),
    ].map((id) => ({ id }));
    const checks = enumerateChecks({ sites, works, extraScopes: opts.extraScopes });
    const rows = diffUserAccess(user, checks, { serviceAccountId: opts.serviceAccountId });
    summary.users += 1;
    summary.checks += checks.length;
    summary.differences += rows.length;
    const byRole = (summary.bySystemRole[String(row.system_role)] ??= emptyReasons());
    for (const diff of rows) {
      summary.byReason[diff.reason] += 1;
      byRole[diff.reason] += 1;
      onRow(diff);
    }
  }
  return { count: page.length, last: page[page.length - 1]?.id };
}
