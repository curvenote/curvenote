/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type * as ScmsServer from '@curvenote/scms-server';

const { withAppSystemContext, dbGetWorkDistribution } = vi.hoisted(() => ({
  withAppSystemContext: vi.fn(async () => ({})),
  dbGetWorkDistribution: vi.fn(async () => ({ rows: [] })),
}));

vi.mock('@curvenote/scms-server', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsServer>();
  return { ...actual, withAppSystemContext };
});
vi.mock('./db.server', () => ({ dbGetWorkDistribution }));

import { loader } from './route';

const call = (query: string) =>
  loader({
    request: new Request(`http://localhost/app/system/migrate${query}`),
    params: {},
    context: {},
  } as never) as Promise<{ params: Record<string, unknown> }>;

describe('Migrate loader', () => {
  beforeEach(() => vi.clearAllMocks());

  test('is gated before it reads the params or the database', async () => {
    withAppSystemContext.mockRejectedValueOnce(new Response(null, { status: 302 }));
    await expect(call('?groupBy=user')).rejects.toBeInstanceOf(Response);
    expect(dbGetWorkDistribution).not.toHaveBeenCalled();
  });

  test('passes the parsed params to the database', async () => {
    await call('?groupBy=site&from=2026-01-01&to=2026-01-31');
    expect(dbGetWorkDistribution).toHaveBeenCalledWith({
      groupBy: 'site',
      from: '2026-01-01',
      to: '2026-01-31',
    });
  });

  test('bad params fall back to defaults and still answer', async () => {
    const result = await call('?groupBy=nope&from=not-a-date');
    expect(result.params.groupBy).toBe('month');
    expect(dbGetWorkDistribution).toHaveBeenCalledTimes(1);
  });
});
