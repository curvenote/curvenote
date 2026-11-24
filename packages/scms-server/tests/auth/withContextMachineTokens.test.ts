/* eslint-disable import/no-extraneous-dependencies */
/**
 * The real `withContext` and the scoped machine tokens. A cron token or a queue stamp as a
 * bearer is refused 401 before any other verifier runs (a cron token is read only by
 * `verifyCronRequest`, on its own endpoint). A job token is refused with 401 on a route that has
 * not opted in (tests/auth/withContextJobToken.test.ts covers the opted-in routes).
 *
 * Only the config, session store and database are mocked.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  argsFor,
  caught,
  machine,
  serializeArgs,
  testConfig,
  users,
} from '../../src/testing/index.js';

const state = vi.hoisted(() => ({
  config: undefined as any,
  userFindUnique: vi.fn(),
}));

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => state.config),
}));
vi.mock('../../src/modules/auth/auth.server.js', () => ({
  authenticatorFactory: vi.fn(async () => ({})),
}));
vi.mock('../../src/session.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  sessionStorageFactory: vi.fn(async () => ({
    getSession: vi.fn(async () => ({ get: () => undefined })),
    destroySession: vi.fn(async () => ''),
  })),
}));
vi.mock('../../src/backend/minimumClient.server.js', async (importOriginal) => ({
  ...((await importOriginal()) as object),
  throwOnMinimumCurvenoteClientVersion: vi.fn(async () => undefined),
}));
vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({ user: { findUnique: state.userFindUnique } })),
}));

import { withAPISecureContext, withContext } from '../../src/backend/context.server.js';

const JOB = { id: 'job-1', type: 'CONVERTER_TASK' };
const ENDPOINT = { method: 'POST', path: '/v1/cron/tick' };

const TOKENS: Record<string, () => Promise<string>> = {
  'a new job token': () => machine.jobToken({ ...JOB, invokedBy: 'sa-1' }),
  'a new cron token': () => machine.cronToken(ENDPOINT),
  'a queue stamp': () => machine.queueStamp(JOB),
};

const spies: ReturnType<typeof vi.spyOn>[] = [];

beforeEach(() => {
  state.config = testConfig();
  state.userFindUnique.mockReset();
  state.userFindUnique.mockImplementation(async () => users.serviceAccount());
  for (const method of ['log', 'info', 'warn', 'error'] as const) {
    spies.push(vi.spyOn(console, method).mockImplementation(() => undefined));
  }
});
afterEach(() => {
  spies.splice(0).forEach((spy) => spy.mockRestore());
});

function args(token: string) {
  return argsFor('POST', '/v1/jobs/job-1', { authorization: `Bearer ${token}` });
}

describe('withContext and the scoped machine tokens', () => {
  test('a new job token on a route that has not opted in is 401', async () => {
    const token = await TOKENS['a new job token']();
    for (const opts of [{}, { allowJobHandshake: true }]) {
      const thrown = await caught(() => withContext(args(token), opts));
      expect(thrown).toBeInstanceOf(Response);
      expect((thrown as Response).status).toBe(401);
    }
    expect(state.userFindUnique).not.toHaveBeenCalled();
  });

  test('a cron token on withContext is 401', async () => {
    const token = await TOKENS['a new cron token']();
    for (const authorization of [`Bearer ${token}`, token, `bearer ${token}`]) {
      for (const opts of [{}, { allowJobHandshake: true }]) {
        for (const wrapper of [withContext, withAPISecureContext]) {
          const request = argsFor('POST', '/v1/jobs/job-1', { authorization });
          const thrown = await caught(() => wrapper(request, opts));
          expect(thrown).toBeInstanceOf(Response);
          expect((thrown as Response).status).toBe(401);
        }
      }
    }
    expect(state.userFindUnique).not.toHaveBeenCalled();
  });

  test('a cron token is refused even when it names the endpoint being called', async () => {
    const token = await machine.cronToken({ method: 'GET', path: '/v1' });
    const thrown = await caught(() =>
      withContext(argsFor('GET', '/v1', { authorization: `Bearer ${token}` })),
    );
    expect((thrown as Response).status).toBe(401);
  });

  test('a queue stamp on withContext is 401', async () => {
    const stamp = await TOKENS['a queue stamp']();
    for (const opts of [{}, { allowJobHandshake: true }]) {
      for (const wrapper of [withContext, withAPISecureContext]) {
        const thrown = await caught(() => wrapper(args(stamp), opts));
        expect(thrown).toBeInstanceOf(Response);
        expect((thrown as Response).status).toBe(401);
      }
    }
    expect(state.userFindUnique).not.toHaveBeenCalled();
  });

  test('a route with noTokens never reads the header: a machine token changes nothing', async () => {
    for (const name of ['a new job token', 'a new cron token', 'a queue stamp']) {
      const ctx = await withContext(args(await TOKENS[name]()), { noTokens: true });
      expect(ctx.user).toBeUndefined();
      expect(ctx.authorized.handshake).toBe(false);
    }
  });

  test('new job and cron tokens are refused 401 by withAPISecureContext', async () => {
    for (const name of ['a new job token', 'a new cron token']) {
      const token = await TOKENS[name]();
      const thrown = await caught(() =>
        withAPISecureContext(args(token), { allowJobHandshake: true }),
      );
      expect((thrown as Response).status).toBe(401);
    }
  });

  test('no log line carries a machine token', async () => {
    const tokens = await Promise.all(Object.values(TOKENS).map((make) => make()));
    for (const token of tokens) {
      await caught(() => withAPISecureContext(args(token), { allowJobHandshake: true }));
    }
    const lines = spies.flatMap((spy) => spy.mock.calls.map(serializeArgs));
    for (const token of tokens) {
      for (const line of lines) expect(line).not.toContain(token);
    }
  });
});
