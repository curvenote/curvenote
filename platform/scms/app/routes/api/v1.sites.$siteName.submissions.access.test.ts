/* eslint-disable import/no-extraneous-dependencies */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SystemRole, WorkRole } from '@curvenote/scms-db';

const withSecureSiteContext = vi.fn();
const findWorkByVersion = vi.fn();
const dbGetUserWorkRoles = vi.fn();
const createSubmission = vi.fn(async () => ({ id: 'submission-1' }));

const collection = {
  id: 'collection-1',
  open: true,
  workflow: 'SIMPLE',
  slug: 'c',
  content: {},
  kinds: [{ id: 'kind-1', default: true }],
};

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return {
    ...actual,
    withSecureSiteContext,
    ensureJsonBodyFromMethod: vi.fn(async () => ({ work_version_id: WORK_VERSION_ID })),
    findWorkByVersion,
    dbGetUserWorkRoles,
    sites: {
      ...actual.sites,
      collections: { get: vi.fn(async () => collection) },
      kinds: { get: vi.fn(async () => ({ id: 'kind-1' })) },
      submissions: { create: createSubmission },
    },
  };
});

vi.mock('../../extensions/server', () => ({ extensions: [] }));

const WORK_VERSION_ID = '0190c3a4-0000-7000-8000-000000000001';

const { action } = await import('./v1.sites.$siteName.submissions');

function makeUser(system_role: SystemRole | null = null) {
  return { id: 'user-1', system_role, site_roles: [], work_roles: [], roles: [] };
}

function makeCtx(user = makeUser(), handshake = false) {
  return {
    site: { name: 'site-1', external: false },
    $config: { app: { extensions: {} } },
    user,
    authorized: { handshake, curvenote: !handshake },
  };
}

function workRoles(role: WorkRole) {
  return [{ id: 'wu-1', work_id: 'work-1', user_id: 'user-1', role }];
}

function args() {
  return {
    params: { siteName: 'site-1' },
    request: new Request('http://localhost/v1/sites/site-1/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ work_version_id: WORK_VERSION_ID }),
    }),
  } as never;
}

describe('POST /v1/sites/:siteName/submissions action', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    withSecureSiteContext.mockResolvedValue(makeCtx());
    findWorkByVersion.mockResolvedValue({ id: 'work-1', version_id: WORK_VERSION_ID });
    dbGetUserWorkRoles.mockResolvedValue([]);
  });

  it('creates the submission for a work Owner', async () => {
    dbGetUserWorkRoles.mockResolvedValue(workRoles(WorkRole.OWNER));
    const response = await action(args());
    expect(response.status).toBe(201);
    expect(dbGetUserWorkRoles).toHaveBeenCalledWith('user-1', 'work-1');
    expect(createSubmission).toHaveBeenCalledOnce();
  });

  it('creates the submission for a work Contributor', async () => {
    dbGetUserWorkRoles.mockResolvedValue(workRoles(WorkRole.CONTRIBUTOR));
    const response = await action(args());
    expect(response.status).toBe(201);
    expect(createSubmission).toHaveBeenCalledOnce();
  });

  it('returns 403 for a work Viewer', async () => {
    dbGetUserWorkRoles.mockResolvedValue(workRoles(WorkRole.VIEWER));
    await expect(action(args())).rejects.toMatchObject({ status: 403 });
    expect(createSubmission).not.toHaveBeenCalled();
  });

  it('returns 404 for a user with no role on the work', async () => {
    await expect(action(args())).rejects.toMatchObject({ status: 404 });
    expect(createSubmission).not.toHaveBeenCalled();
  });

  it('returns 404 for an unknown work version', async () => {
    findWorkByVersion.mockResolvedValue(null);
    await expect(action(args())).rejects.toMatchObject({ status: 404 });
    expect(createSubmission).not.toHaveBeenCalled();
  });

  it('creates the submission for a system admin with no role on the work', async () => {
    withSecureSiteContext.mockResolvedValue(makeCtx(makeUser(SystemRole.ADMIN)));
    const response = await action(args());
    expect(response.status).toBe(201);
    expect(createSubmission).toHaveBeenCalledOnce();
  });

  it('creates the submission for a handshake (service account) call', async () => {
    withSecureSiteContext.mockResolvedValue(makeCtx(makeUser(SystemRole.SYSTEM_SERVICE), true));
    const response = await action(args());
    expect(response.status).toBe(201);
    expect(createSubmission).toHaveBeenCalledOnce();
  });
});
