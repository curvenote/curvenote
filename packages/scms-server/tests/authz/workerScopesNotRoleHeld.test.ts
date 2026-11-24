/**
 * `machine:*`, `job:read` and `job:update` are never held
 * through a role. Job and cron tokens carry `machine:*`, and job owners get `job:read` and
 * `job:update` from `jobOwnerGrants`; a system role row or a custom role that lists them grants
 * nothing, as `system:*` grants nothing on a role that may not hold it. Other `job:` scopes (such
 * as `job:create:*`) stay role-holdable.
 */
import { describe, expect, it } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import { isRoleUnholdableScope, job, machine, system } from '@curvenote/scms-core/server';
import {
  authorize,
  customRoleScopes,
  effectiveSystemScopes,
  principalForUser,
} from '../../src/backend/authz/index.js';
import { allowedSystemRoleScopes } from '../../src/backend/authz/systemScopes.server.js';
import { userHasScope } from '../../src/backend/scopes.helpers.server.js';
import { makeUser } from '../../src/testing/index.js';

const WORKER_SCOPES = [
  machine.uploadsCommit,
  machine.endpointsInvoke,
  machine.submissionStatusWrite,
  job.read,
  job.update,
];

describe('worker-only scopes are never role-held', () => {
  it('isRoleUnholdableScope is true for machine:*, job:read and job:update only', () => {
    for (const scope of WORKER_SCOPES) expect(isRoleUnholdableScope(scope), scope).toBe(true);
    for (const scope of [
      'work:read',
      'site:update',
      system.admin,
      'app:works:feature',
      'jobs:x',
      'job:create:cli-check',
    ]) {
      expect(isRoleUnholdableScope(scope), scope).toBe(false);
    }
  });

  it('job:create:* stays role-holdable', () => {
    const user = makeUser({
      system_scopes: ['work:list', 'job:create:cli-check'],
      custom_roles: [{ name: 'creator', scopes: ['job:create:cli-check'] }],
    });
    expect(effectiveSystemScopes(user)).toEqual(['work:list', 'job:create:cli-check']);
    expect(customRoleScopes(user)).toEqual(['job:create:cli-check']);
    expect(allowedSystemRoleScopes(SystemRole.SERVICE, ['job:create:cli-check'])).toEqual([
      'job:create:cli-check',
    ]);
  });

  it('allowedSystemRoleScopes drops them for every system role, ADMIN and SYSTEM_SERVICE included', () => {
    for (const role of Object.values(SystemRole)) {
      expect(allowedSystemRoleScopes(role, ['work:list', ...WORKER_SCOPES]), role).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/^(machine:|job:(read|update)$)/)]),
      );
    }
    expect(allowedSystemRoleScopes(SystemRole.ADMIN, [system.admin, job.read])).toEqual([
      system.admin,
    ]);
  });

  it('effectiveSystemScopes and customRoleScopes drop them', () => {
    const user = makeUser({
      system_scopes: ['work:list', ...WORKER_SCOPES],
      custom_roles: [{ name: 'worker', scopes: ['app:works:feature', ...WORKER_SCOPES] }],
    });
    expect(effectiveSystemScopes(user)).toEqual(['work:list']);
    expect(customRoleScopes(user)).toEqual(['app:works:feature']);
  });

  it('a user whose system role or custom role lists them is authorized for no upload, job or endpoint', () => {
    for (const user of [
      makeUser({ system_scopes: ['work:list', ...WORKER_SCOPES] }),
      makeUser({ custom_roles: [{ name: 'worker', scopes: WORKER_SCOPES }] }),
      makeUser({
        system_role: SystemRole.ADMIN,
        system_scopes: [system.admin, ...WORKER_SCOPES],
      }),
    ]) {
      const principal = principalForUser(user);
      expect(
        authorize(principal, machine.uploadsCommit, { kind: 'upload', cdn: 'any', key: 'a/b' }),
      ).toBe(false);
      expect(authorize(principal, job.read, { kind: 'job', id: 'someone-elses' })).toBe(false);
      expect(
        authorize(principal, machine.endpointsInvoke, {
          kind: 'endpoint',
          method: 'POST',
          path: '/v1/jobs/promote-scheduled',
        }),
      ).toBe(false);
      expect(
        authorize(principal, machine.submissionStatusWrite, { kind: 'submission', id: 's' }),
      ).toBe(false);
    }
  });

  it('the legacy helper does not answer true for them either', () => {
    const user = makeUser({ custom_roles: [{ name: 'worker', scopes: WORKER_SCOPES }] });
    for (const scope of WORKER_SCOPES) expect(userHasScope(user, scope), scope).toBe(false);
  });

  it('job owner grants still come from jobOwnerGrants', () => {
    const user = makeUser();
    const principal = principalForUser(user, [
      { scope: job.read, resource: { kind: 'job', id: 'job-1' }, via: 'job_owner' },
    ]);
    expect(authorize(principal, job.read, { kind: 'job', id: 'job-1' })).toBe(true);
  });
});
