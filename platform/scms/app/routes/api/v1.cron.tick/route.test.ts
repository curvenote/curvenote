/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  secret: 'app-config-secret',
  runDueCronJobs: vi.fn(async () => undefined),
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getConfig: vi.fn(async () => ({ api: { cron: { secret: mocks.secret } } })),
  runDueCronJobs: mocks.runDueCronJobs,
}));
vi.mock('@vercel/functions', () => ({ waitUntil: vi.fn() }));

const { action } = await import('./route');

function tick(secret: string) {
  const request = new Request('http://localhost/v1/cron/tick', {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}` },
  });
  return action({ request } as never);
}

describe('cron tick route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.secret = 'app-config-secret';
  });

  it('accepts a tick carrying api.cron.secret', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await tick('app-config-secret');

    expect(response.status).toBe(202);
    expect(error).not.toHaveBeenCalled();
  });

  it('logs a refused tick as an error that points at the fix, without the secret it got', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const response = await tick('stale-db-secret');

    expect(response.status).toBe(401);
    expect(mocks.runDueCronJobs).not.toHaveBeenCalled();
    const logged = error.mock.calls.flat().join(' ');
    expect(logged).toContain('api.cron.secret');
    expect(logged).toContain('Push secret from app-config');
    expect(logged).not.toContain('stale-db-secret');
  });

  it('logs that api.cron.secret is not set when it is empty', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.secret = '';

    const response = await tick('stale-db-secret');

    expect(response.status).toBe(401);
    expect(error.mock.calls.flat().join(' ')).toContain('api.cron.secret is not set');
  });
});
