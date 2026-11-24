// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionStorage } from 'react-router';
import type { Session } from '../session.server.js';

const { prisma } = vi.hoisted(() => ({
  prisma: { user: { findUnique: vi.fn() } },
}));

vi.mock('./prisma.server.js', () => ({ getPrismaClient: async () => prisma }));
vi.mock('./roles.server.js', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getSystemRoleScopeConfig: async () => ({ scopes: [] }),
}));

const { Context } = await import('./context.server.js');

function dbUser(session_version: number) {
  return {
    id: 'u1',
    system_role: 'USER',
    session_version,
    roles: [],
    site_roles: [],
    work_roles: [],
    linkedAccounts: [],
  };
}

function sessionWith(user: Record<string, unknown>) {
  return { get: (key: string) => (key === 'user' ? user : undefined) } as unknown as Session;
}

function context() {
  const storage = { destroySession: async () => 'cleared' } as unknown as SessionStorage;
  return new Context({} as any, {} as any, storage, new Request('http://localhost/app'));
}

describe('verifySession', () => {
  beforeEach(() => {
    prisma.user.findUnique.mockResolvedValue(dbUser(0));
  });

  it('accepts a session from before session versions, while the user is on version 0', async () => {
    const ctx = context();
    await ctx.verifySession(sessionWith({ userId: 'u1' }));
    expect(ctx.$verifiedSession).toBe(true);
    expect(ctx.user?.id).toBe('u1');
  });

  it('accepts a session on the current version', async () => {
    prisma.user.findUnique.mockResolvedValue(dbUser(3));
    const ctx = context();
    await ctx.verifySession(sessionWith({ userId: 'u1', sessionVersion: 3 }));
    expect(ctx.$verifiedSession).toBe(true);
  });

  it('signs out a session whose version is behind, and clears its cookie', async () => {
    prisma.user.findUnique.mockResolvedValue(dbUser(1));
    const ctx = context();
    const thrown = await ctx.verifySession(sessionWith({ userId: 'u1' })).catch((e) => e);
    expect(thrown).toBeInstanceOf(Response);
    expect(thrown.status).toBe(302);
    expect(thrown.headers.get('Location')).toBe('/login');
    expect(thrown.headers.get('Set-Cookie')).toBe('cleared');
    expect(ctx.$verifiedSession).toBe(false);
    expect(ctx.user).toBeUndefined();
  });
});
