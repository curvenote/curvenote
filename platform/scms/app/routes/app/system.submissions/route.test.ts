/* eslint-disable import/no-extraneous-dependencies */
/**
 * `add-work-user` on /app/system/submissions with no work, user or role is the caller's
 * mistake: 400 in the route action error shape, before any write (it was a 500 from the database).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsServer from '@curvenote/scms-server';
import { routeCtx, users } from '@curvenote/scms-server/testing';

const { prisma } = vi.hoisted(() => ({
  prisma: {
    workUser: { create: vi.fn(), findUnique: vi.fn(), delete: vi.fn() },
    work: { findUnique: vi.fn(async () => null) },
  },
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsServer>();
  return {
    ...actual,
    withAppSystemContext: vi.fn(async () => routeCtx({ user: users.systemAdmin() })),
    getPrismaClient: vi.fn(async () => prisma),
  };
});

vi.mock('./sites-select.server.js', () => ({ dbListSitesForSelect: vi.fn(async () => []) }));

import { action } from './route';

function post(fields: Record<string, string>) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  const request = new Request('http://localhost/app/system/submissions', { method: 'POST', body });
  return action({ request, params: {}, context: {} } as any);
}

describe('system.submissions add-work-user', () => {
  beforeEach(() => vi.clearAllMocks());

  it('with no work, user or role returns 400 in the general error shape, and writes nothing', async () => {
    const result = await post({ formAction: 'add-work-user' });
    expect((result as { init?: { status?: number } }).init?.status).toBe(400);
    expect((result as { data?: unknown }).data).toMatchObject({
      error: { type: 'general', message: expect.any(String) },
    });
    expect(prisma.workUser.create).not.toHaveBeenCalled();
  });

  it('with an unknown role returns 400, and writes nothing', async () => {
    const result = await post({
      formAction: 'add-work-user',
      workId: 'w-1',
      userId: 'u-1',
      role: 'NOT_A_ROLE',
    });
    expect((result as { init?: { status?: number } }).init?.status).toBe(400);
    expect(prisma.workUser.create).not.toHaveBeenCalled();
  });
});
