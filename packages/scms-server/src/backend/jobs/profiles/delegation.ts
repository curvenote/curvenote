/**
 * Delegation can only narrow: a job token may carry a detail only when the user who
 * invoked the job holds the scope that detail stands for, on the job's work or site, and the
 * resource the detail names belongs to that work or site. Checked with `authorize`, so there
 * is no bypass.
 *
 * Only grants on the job's own work or site delegate: a raw `work:` / `site:` scope held through a
 * system or custom role (an `all` grant) delegates nothing, as the legacy `userHasWorkScope` gives
 * such a holder no access to a work either.
 */
import type { AuthorizationDetail, ProfileJob, TokenProfile } from '@curvenote/scms-core';
import { decide } from '../../authz/authorize.js';
import type { Decision, Need, Principal } from '../../authz/types.js';
import { isAuthorizationDetail } from '../../machine-tokens/details.js';

export type DelegationRule = null | { anyOf: { scope: string; on: 'work' | 'site' }[] };

/** Detail type → what the invoking user must hold. `null`: nothing. An empty `anyOf`: never. */
export const DELEGATED_FROM: Record<AuthorizationDetail['type'], DelegationRule> = {
  job: null,
  work_version: { anyOf: [{ scope: 'work:update', on: 'work' }] },
  upload: { anyOf: [{ scope: 'work:update', on: 'work' }] },
  submission: {
    anyOf: [
      { scope: 'work:submissions:update', on: 'work' },
      { scope: 'site:submissions:update', on: 'site' },
    ],
  },
  check_run: { anyOf: [{ scope: 'work:checks:dispatch', on: 'work' }] },
  /** Not delegable: cron tokens only. */
  endpoint: { anyOf: [] },
};

/**
 * What delegation needs to know about the resources a profile's details name, loaded by the
 * caller from the database (never from the job's payload): which work or site each belongs to.
 * `memoryDelegationFacts` in `@curvenote/scms-server/testing` holds them in memory for tests.
 */
export type DelegationFacts = {
  /** The work a work version belongs to; null when there is no such version. */
  workOfWorkVersion(workVersionId: string): Promise<string | null>;
  /** The site and work of a submission; null when there is no such submission. */
  submission(submissionId: string): Promise<{ siteId: string; workId: string | null } | null>;
  /** The work a check run belongs to (through its work version); null when there is none. */
  workOfCheckRun(runId: string): Promise<string | null>;
  /**
   * The works whose versions keep files on `cdn` under `keyPrefix`, or whose files `keyPrefix`
   * lies under: every work an upload grant on that prefix could write to.
   */
  worksUnderUploadPrefix(cdn: string, keyPrefix: string): Promise<string[]>;
};

type Bound = { anyOf: Need[] } | { refused: string };

const refuse = (reason: string): Decision => ({ allowed: false, reason });

function describeNeeds(anyOf: Need[]): string {
  return anyOf
    .map((need) => `${need.scope} on ${need.resource.kind} ${(need.resource as { id: string }).id}`)
    .join(' or ');
}

/** The rule's needs on the job's work or site, keeping only the targets the detail belongs to. */
function needsOn(
  rule: NonNullable<DelegationRule>,
  targets: { work?: string | null; site?: string | null },
): Need[] {
  return rule.anyOf.flatMap(({ scope, on }) => {
    const id = targets[on];
    return id ? [{ scope, resource: { kind: on, id } }] : [];
  });
}

/** Where a detail must be checked, or why it cannot be delegated at all. */
async function bind(
  detail: AuthorizationDetail,
  rule: NonNullable<DelegationRule>,
  job: ProfileJob,
  facts: DelegationFacts,
): Promise<Bound> {
  const workId = job.workId || undefined;
  const siteId = job.siteId || undefined;
  const onJobWork = (owner: string | null | undefined) => !!workId && owner === workId;
  switch (detail.type) {
    case 'work_version':
      if (!onJobWork(await facts.workOfWorkVersion(detail.id))) {
        return { refused: `work version ${detail.id} is not on the job's work` };
      }
      return { anyOf: needsOn(rule, { work: workId }) };
    case 'check_run':
      if (!onJobWork(await facts.workOfCheckRun(detail.id))) {
        return { refused: `check run ${detail.id} is not on the job's work` };
      }
      return { anyOf: needsOn(rule, { work: workId }) };
    case 'upload': {
      const works = await facts.worksUnderUploadPrefix(detail.cdn, detail.key_prefix);
      if (works.length === 0 || !works.every(onJobWork)) {
        return {
          refused: `upload prefix ${detail.cdn} ${detail.key_prefix} does not hold only the job's work files`,
        };
      }
      return { anyOf: needsOn(rule, { work: workId }) };
    }
    case 'submission': {
      const found = await facts.submission(detail.id);
      const anyOf = found
        ? needsOn(rule, {
            work: onJobWork(found.workId) ? workId : undefined,
            site: !!siteId && found.siteId === siteId ? siteId : undefined,
          })
        : [];
      if (anyOf.length === 0) {
        return { refused: `submission ${detail.id} is not on the job's work or site` };
      }
      return { anyOf };
    }
    default:
      return { refused: `a ${detail.type} detail is not delegable` };
  }
}

/**
 * Passes when every detail the profile gives for this job is valid, of a known type, names a
 * resource on the job's work or site (from `facts`), and has one need the invoker meets through a
 * grant on that work or site. Never throws on a profile that cannot build its details (an unsafe
 * upload prefix): that is a refusal. The reason names the first unmet detail.
 */
export async function checkDelegation(
  invoker: Principal,
  profile: TokenProfile,
  job: ProfileJob,
  facts: DelegationFacts,
): Promise<Decision> {
  let details: unknown;
  try {
    details = profile.details(job);
  } catch (err) {
    const why = err instanceof Error ? err.message : 'an error';
    return refuse(`${profile.jobType} cannot build its details for job ${job.id}: ${why}`);
  }
  if (!Array.isArray(details)) return refuse(`${profile.jobType} gave no list of details`);

  // Only grants on a named work or site delegate; role-held `all` grants do not
  const delegating: Principal = {
    ...invoker,
    grants: invoker.grants.filter((grant) => grant.resource.kind !== 'all'),
  };

  let last: Decision = {
    allowed: true,
    reason: `${profile.jobType} delegates nothing beyond the job`,
  };
  for (const detail of details as unknown[]) {
    if (!isAuthorizationDetail(detail)) {
      return refuse(
        `${profile.jobType} gave an invalid detail (an unknown type, a missing field or an unsafe upload prefix)`,
      );
    }
    if (!Object.prototype.hasOwnProperty.call(DELEGATED_FROM, detail.type)) {
      return refuse(`${profile.jobType} gave a ${detail.type} detail, which is not delegable`);
    }
    if (detail.type === 'job') {
      if (detail.id !== job.id)
        return refuse(`${profile.jobType} names job ${detail.id}, not ${job.id}`);
      continue;
    }
    const rule = DELEGATED_FROM[detail.type];
    if (!rule) continue;
    if (rule.anyOf.length === 0) {
      return refuse(`${profile.jobType} gives a grant that is not delegable (${detail.type})`);
    }
    const bound = await bind(detail, rule, job, facts);
    if ('refused' in bound) return refuse(`${profile.jobType}: ${bound.refused}`);
    const met = bound.anyOf
      .map((need) => decide(delegating, need.scope, need.resource))
      .find((decision) => decision.allowed);
    if (!met) {
      return refuse(
        `${profile.jobType} needs ${describeNeeds(bound.anyOf)}, which ${invoker.kind} does not hold on that resource`,
      );
    }
    last = met;
  }
  return last;
}
