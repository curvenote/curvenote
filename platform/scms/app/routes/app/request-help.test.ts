/* eslint-disable import/no-extraneous-dependencies */
/**
 * POST /app/request-help emails support only for a caller holding `app:help:request`
 * (USER and SERVICE hold it, a system admin passes through the bypass), checked before the form is
 * read. A real user whose system role is ANON holds no scope.
 *
 * The wrapper is mocked; `requireScopes` is the built one.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';

const withAppContext = vi.fn();
const sendEmail = vi.fn();

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, any>;
  return { ...actual, withAppContext };
});

const { makeUser, users } = await import('@curvenote/scms-server/testing');
const { action } = await import('./request-help');

function requestHelp(message?: string, fields: Record<string, string> = {}) {
  const body = new FormData();
  if (message !== undefined) body.set('message', message);
  Object.entries(fields).forEach(([key, value]) => {
    body.set(key, value);
  });
  return {
    params: {},
    request: new Request('http://localhost/app/request-help', { method: 'POST', body }),
  } as never;
}

async function statusOf(promise: Promise<unknown>): Promise<number> {
  try {
    const result = (await promise) as { init?: { status?: number } } | undefined;
    return result?.init?.status ?? 200;
  } catch (thrown) {
    if (thrown instanceof Response) return thrown.status;
    throw thrown;
  }
}

function as(user: unknown) {
  withAppContext.mockResolvedValue({
    user,
    $config: { app: { branding: { supportEmail: 'support@scms.test' } } },
    sendEmail,
  });
}

describe('POST /app/request-help asks for app:help:request', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendEmail.mockResolvedValue(undefined);
  });

  it.each([
    ['USER', () => users.user()],
    ['SERVICE', () => makeUser({ system_role: SystemRole.SERVICE })],
    ['system admin', () => users.systemAdmin()],
  ])('a %s sends a help request', async (_label, make) => {
    as(make());
    expect(await statusOf(action(requestHelp('Please help')))).toBe(200);
    expect(sendEmail).toHaveBeenCalledOnce();
  });

  it('request help returns 403 without app:help:request (a user whose system role is ANON)', async () => {
    as(makeUser({ system_role: SystemRole.ANON }));
    expect(await statusOf(action(requestHelp('Please help')))).toBe(403);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('an empty message is still a 400 for a caller holding the scope', async () => {
    as(users.user());
    expect(await statusOf(action(requestHelp()))).toBe(400);
  });

  it('a compute upsell request is addressed as adding Compute to the site', async () => {
    as(users.user());
    expect(
      await statusOf(
        action(
          requestHelp('I’d like to learn more about adding Compute.', {
            intent: 'compute-upsell',
            siteTitle: 'My Journal',
          }),
        ),
      ),
    ).toBe(200);
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ subject: 'Adding Compute to My Journal' }),
    );
  });
});
