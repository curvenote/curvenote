/* eslint-disable import/no-extraneous-dependencies */
/**
 * `my.submissions.get` (`src/backend/loaders/my/submissions/get.server.ts`, behind
 * GET /v1/my/submissions/:submissionId) finds the submission through the caller's work membership
 * and then asks for `work:read` on its work (`requireWorkScope`, refused 404). Every work role
 * holds `work:read` (VIEWER lacks `work:submissions:read`), so the answer is the same for every
 * member; a submission found for a caller with no role on its work (which the membership query
 * rules out) is refused.
 *
 * The submission lookup and the DTO are mocked.
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { SystemRole, WorkRole } from '@curvenote/scms-db';
import { caught, makeUser, routeCtx, users } from '../../src/testing/index.js';

const db = vi.hoisted(() => ({ submission: null as any }));

vi.mock('../../src/backend/loaders/sites/submissions/get.server.js', () => ({
  dbGetSubmission: vi.fn(async () => db.submission),
  formatSubmissionDTO: vi.fn((_ctx: unknown, submission: { id: string }) => ({
    id: submission.id,
  })),
}));

const { default: getMySubmission } =
  await import('../../src/backend/loaders/my/submissions/get.server.js');

const WORK_ID = 'work-1';

beforeEach(() => {
  db.submission = { id: 'sub-1', work_id: WORK_ID, site: { id: 'site-1', name: 'science' } };
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

async function statusOf(user: ReturnType<typeof makeUser>): Promise<number | 'ok'> {
  const thrown = await caught(() => getMySubmission(routeCtx({ user }) as any, [], 'sub-1'));
  if (thrown === undefined) return 'ok';
  if (thrown instanceof Response) return thrown.status;
  throw thrown;
}

describe('my.submissions.get asks for work:read on the work', () => {
  test.each([WorkRole.OWNER, WorkRole.CONTRIBUTOR, WorkRole.VIEWER])(
    'a %s of the work gets the submission',
    async (role) => {
      expect(await statusOf(makeUser({ work_roles: [{ work_id: WORK_ID, role }] }))).toBe('ok');
    },
  );

  test('a user whose system role is ANON gets it through a work role', async () => {
    const user = makeUser({
      system_role: SystemRole.ANON,
      work_roles: [{ work_id: WORK_ID, role: WorkRole.VIEWER }],
    });
    expect(await statusOf(user)).toBe('ok');
  });

  test('a submission the membership query did not find is 404, as before', async () => {
    db.submission = null;
    expect(
      await statusOf(makeUser({ work_roles: [{ work_id: WORK_ID, role: WorkRole.OWNER }] })),
    ).toBe(404);
  });

  test('a caller with no role on the work is refused 404', async () => {
    expect(await statusOf(users.user())).toBe(404);
  });
});
