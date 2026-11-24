/**
 * Principals and grants: who is asking, what they may do, and on what.
 *
 * A grant is a scope plus a selector naming the resources it covers. `authorize` allows a scope on
 * a resource only through a grant with exactly that scope whose selector covers the resource.
 */
import type { UserDBO, UserWithRolesDBO } from '../db.types.js';

/** What a grant applies to. Only `all` is special: it covers every resource of every kind. */
export type ResourceSelector =
  | { kind: 'all' } // system role or custom role scope
  | { kind: 'site'; id: string } // site role (Site.id, never the name)
  | { kind: 'work'; id: string } // work role
  | { kind: 'job'; id: string } // job owner, job token
  | { kind: 'work_version'; id: string } // job token
  | { kind: 'submission'; id: string } // job token
  | { kind: 'check_run'; id: string } // job token
  | { kind: 'upload'; cdn: string; keyPrefix: string } // job token; keyPrefix always ends in '/'
  | { kind: 'endpoint'; method: string; path: string }; // cron token

export type GrantSource =
  | 'system_role'
  | 'custom_role'
  | 'site_role'
  | 'work_role'
  | 'job_owner'
  | 'token'
  | 'anon_role'
  | 'virtual_site_role'; // PUBLIC / UNRESTRICTED on a site, as addPublicSiteRoles pushes them

export type Grant = { scope: string; resource: ResourceSelector; via?: GrantSource };

/** The resource a check is about. `platform` is for scopes that name no resource; only `all` reaches it. */
export type ResourceRef =
  | { kind: 'platform' }
  | { kind: 'site' | 'work' | 'job' | 'work_version' | 'submission' | 'check_run'; id: string }
  | { kind: 'upload'; cdn: string; key: string }
  | { kind: 'endpoint'; method: string; path: string };

export type AnonymousPrincipal = { kind: 'anonymous'; grants: readonly Grant[] };
export type UserPrincipal = { kind: 'user'; userId: string; grants: readonly Grant[] };
export type JobPrincipal = {
  kind: 'job';
  jobId: string;
  jobType: string;
  onBehalfOf: string;
  client: string;
  jti: string;
  grants: readonly Grant[];
};
export type CronPrincipal = { kind: 'cron'; jti: string; grants: readonly Grant[] };
export type Principal = AnonymousPrincipal | UserPrincipal | JobPrincipal | CronPrincipal;

export type Decision = { allowed: boolean; reason: string; grant?: Grant };
export type Need = { scope: string; resource: ResourceRef };

type SiteRoleName = UserWithRolesDBO['site_roles'][number]['role'];
type WorkRoleName = UserWithRolesDBO['work_roles'][number]['role'];

/** Input is any user the three helpers accept today; missing arrays count as empty. */
export type PrincipalUser = Pick<UserDBO, 'id' | 'system_role'> & {
  system_scopes?: unknown;
  site_roles?: { site_id: string; role: SiteRoleName; site?: { name: string } }[];
  work_roles?: { work_id: string; role: WorkRoleName }[];
  roles?: { role: { scopes: unknown } }[];
};
