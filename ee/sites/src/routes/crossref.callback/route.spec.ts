// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  bringPollForward: vi.fn(),
  getPrismaClient: vi.fn(async () => ({ prisma: true })),
}));
vi.mock('../../backend/jobs/crossrefCallback.server.js', () => ({
  bringPollForward: mocks.bringPollForward,
}));
vi.mock('@curvenote/scms-server', () => ({ getPrismaClient: mocks.getPrismaClient }));

import { action, loader } from './route.js';

function callback(method: string, headers: Record<string, string> = {}) {
  const request = new Request('https://sites.example.com/crossref/callback', { method, headers });
  return { request, params: {}, context: {} } as any;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mocks.bringPollForward.mockResolvedValue('poll_brought_forward');
});

describe('Crossref callback route', () => {
  it.each([
    ['POST', action],
    ['GET', loader],
  ])('passes the CROSSREF-EXTERNAL-ID of a %s to the service', async (method, handler) => {
    const response = await handler(callback(method, { 'CROSSREF-EXTERNAL-ID': 'dep-1' }));

    expect(response.status).toBe(200);
    expect(mocks.bringPollForward).toHaveBeenCalledWith({ prisma: true }, 'dep-1');
  });

  it('passes null when the header is missing', async () => {
    mocks.bringPollForward.mockResolvedValue('missing_id');

    await action(callback('POST'));

    expect(mocks.bringPollForward).toHaveBeenCalledWith({ prisma: true }, null);
  });

  it.each([
    ['missing_id', 200],
    ['unknown_id', 200],
    ['settled', 200],
    ['poll_brought_forward', 200],
    ['no_scheduled_poll', 503],
  ])('answers %s with %i', async (outcome, status) => {
    mocks.bringPollForward.mockResolvedValue(outcome);

    expect((await action(callback('POST'))).status).toBe(status);
  });

  it('logs the id quoted, so a header cannot pass for the line the runbook looks for', async () => {
    mocks.bringPollForward.mockResolvedValue('unknown_id');

    await action(callback('POST', { 'CROSSREF-EXTERNAL-ID': 'test-1" unknown_id' }));

    expect(console.log).toHaveBeenCalledWith(
      '[crossref-callback]',
      '"test-1\\" unknown_id"',
      'unknown_id',
    );
  });

  it('answers 503, never 500, when the database fails', async () => {
    mocks.bringPollForward.mockRejectedValue(new Error('connection refused'));

    expect((await action(callback('POST'))).status).toBe(503);
  });

  it('answers 503 when the database client cannot be created', async () => {
    mocks.getPrismaClient.mockRejectedValueOnce(new Error('pool exhausted'));

    expect((await action(callback('POST'))).status).toBe(503);
  });
});
