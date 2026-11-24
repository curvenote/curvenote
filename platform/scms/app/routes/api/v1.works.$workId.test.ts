/* eslint-disable import/no-extraneous-dependencies */
/**
 * GET /v1/works/:workId asks for `work:read` on the work (`requireWorkScope`, refused 404 as
 * before) before the work is read. Every work role (OWNER, CONTRIBUTOR, VIEWER) holds it, and
 * `works.get` only ever returned the work to a member of it, so the answer is the same; a system
 * admin passes through the bypass and `works.get` decides, as before. A user whose system role is
 * ANON passes through a work role. A job handshake skips the check.
 *
 * The wrapper and `works.get` are mocked; `requireWorkScope` is the built one.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SystemRole, WorkRole } from '@curvenote/scms-db';

const withAPISecureContext = vi.fn();
const worksGet = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return { ...actual, withAPISecureContext, works: { ...actual.works, get: worksGet } };
});

const { makeUser, users } = await import('@curvenote/scms-server/testing');
const { loader } = await import('./v1.works.$workId');

const WORK_ID = 'work-1';

function get(query = '') {
  return {
    params: { workId: WORK_ID },
    request: new Request(`http://localhost/v1/works/${WORK_ID}${query}`),
  } as never;
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  try {
    return ((await promise) as Response).status;
  } catch (thrown) {
    if (thrown instanceof Response) return thrown.status;
    throw thrown;
  }
}

function as(user: unknown, handshake = false) {
  withAPISecureContext.mockResolvedValue({
    user,
    authorized: { curvenote: !handshake, handshake },
  });
}

const member = (role: WorkRole, system_role: SystemRole = SystemRole.USER) =>
  makeUser({ system_role, work_roles: [{ work_id: WORK_ID, role }] });

describe('GET /v1/works/:workId asks for work:read on the work', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    worksGet.mockResolvedValue({ id: WORK_ID });
  });

  it.each([WorkRole.OWNER, WorkRole.CONTRIBUTOR, WorkRole.VIEWER])(
    'a %s of the work gets it (200)',
    async (role) => {
      as(member(role));
      expect(await statusOf(loader(get()))).toBe(200);
      expect(worksGet).toHaveBeenCalledOnce();
    },
  );

  it('a user with no role on the work is refused 404 before the work is read', async () => {
    as(makeUser({ work_roles: [{ work_id: 'work-other', role: WorkRole.OWNER }] }));
    expect(await statusOf(loader(get()))).toBe(404);
    expect(worksGet).not.toHaveBeenCalled();
  });

  it('a system admin passes the check and works.get decides, as before', async () => {
    as(users.systemAdmin());
    expect(await statusOf(loader(get()))).toBe(200);
    expect(worksGet).toHaveBeenCalledOnce();
  });

  it('a user whose system role is ANON passes through a work role', async () => {
    as(member(WorkRole.VIEWER, SystemRole.ANON));
    expect(await statusOf(loader(get()))).toBe(200);
  });

  it('a job handshake skips the check', async () => {
    as(makeUser({ system_role: SystemRole.ANON }), true);
    expect(await statusOf(loader(get()))).toBe(200);
  });

  it('with ?submission= the check is left to works.get (site:submissions:read on the submission)', async () => {
    as(users.user());
    expect(await statusOf(loader(get('?submission=sub-1')))).toBe(200);
    expect(worksGet).toHaveBeenCalledWith(expect.anything(), WORK_ID, 'sub-1');
  });
});
