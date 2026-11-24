/* eslint-disable import/no-extraneous-dependencies */
/**
 * Info item "reaper activity": a worker that only uploads (stage, commit) or writes
 * its work version (files, contains) changes nothing on its job, so the stale job reaper took it
 * for dead. `countJobActivity` counts such a request, by the job's own token or legacy handshake,
 * as that job's activity (`touchRunningJob`) while `api.jobReaper.mode` is not off; off (the
 * default) writes nothing. It never throws.
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { routeCtx, testConfig, users } from '../../src/testing/index.js';

const state = vi.hoisted(() => ({ config: undefined as any, touched: [] as string[] }));

vi.mock('../../src/app-config.server.js', () => ({
  getConfig: vi.fn(async () => state.config),
}));
vi.mock('../../src/backend/jobs/tokenExchange/touch.server.js', () => ({
  touchRunningJob: vi.fn(async (jobId: string) => {
    state.touched.push(jobId);
  }),
}));

const { countJobActivity } = await import('../../src/backend/jobTokenContext.server.js');

const reaper = (mode: string) => testConfig({ api: { jobReaper: { mode } } as any });
const byJobToken = () => routeCtx({ job: { jobId: 'job-token-1', jobType: 'CONVERTER_TASK' } });
const byHandshake = () =>
  routeCtx({
    user: users.serviceAccount(),
    handshake: { jobId: 'job-handshake-1', jobType: 'CONVERTER_TASK' },
  });

beforeEach(() => {
  state.config = testConfig();
  state.touched = [];
});

describe('countJobActivity', () => {
  test('reaper activity: with the reaper on or in dry-run, a job token request touches its job', async () => {
    for (const mode of ['on', 'dry-run']) {
      state.config = reaper(mode);
      await countJobActivity(byJobToken() as any);
    }
    expect(state.touched).toEqual(['job-token-1', 'job-token-1']);
  });

  test("reaper activity: a legacy handshake request touches the handshake's job", async () => {
    state.config = reaper('on');
    await countJobActivity(byHandshake() as any);
    expect(state.touched).toEqual(['job-handshake-1']);
  });

  test('reaper activity: off (the default) writes nothing', async () => {
    await countJobActivity(byJobToken() as any);
    await countJobActivity(byHandshake() as any);
    state.config = reaper('off');
    await countJobActivity(byJobToken() as any);
    expect(state.touched).toEqual([]);
  });

  test('reaper activity: a user request (no job credential) touches nothing', async () => {
    state.config = reaper('on');
    await countJobActivity(routeCtx({ user: users.workOwner() }) as any);
    expect(state.touched).toEqual([]);
  });

  test('reaper activity: an invalid reaper block reads as off, and nothing throws', async () => {
    state.config = testConfig({ api: { jobReaper: { mode: 'sometimes' } } as any });
    await expect(countJobActivity(byJobToken() as any)).resolves.toBeUndefined();
    expect(state.touched).toEqual([]);
  });
});
