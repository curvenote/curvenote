// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';

const mockGetPrismaClient = vi.fn();

vi.mock('../../../../prisma.server.js', () => ({
  getPrismaClient: () => mockGetPrismaClient(),
}));

import { dbUpdateDraftMetadata, saveDraftMetadata } from './access.server.js';

const draft = { id: 'sv_81c2', work_version_id: 'wv_7d31' };
const guard = { id: 'sv_81c2', work_version_id: 'wv_7d31', status: 'DRAFT' };
const stamp = { template: 'test-form', version: 1 };

type Row = { metadata: object; occ: number };

function txWith(reads: (Row | null)[], writes: object[][]) {
  const findFirst = vi.fn(async () => reads.shift() ?? null);
  const updateManyAndReturn = vi.fn(async () => writes.shift() ?? []);
  return {
    tx: { submissionVersion: { findFirst, updateManyAndReturn } } as never,
    findFirst,
    updateManyAndReturn,
  };
}

const withStep = (metadata: unknown) => {
  const current = metadata as { form: object };
  return { ...current, form: { ...current.form, resumeStep: { index: 2, version: 1 } } };
};

describe('dbUpdateDraftMetadata', () => {
  it('writes the change to the metadata it reads, only while the draft and its occ are as read', async () => {
    const { tx, findFirst, updateManyAndReturn } = txWith(
      [{ metadata: { form: stamp }, occ: 4 }],
      [[{ id: 'sv_81c2' }]],
    );

    await dbUpdateDraftMetadata(tx, draft, { metadata: withStep, data: { date_modified: 'now' } });

    expect(findFirst).toHaveBeenCalledWith({ where: guard, select: { metadata: true, occ: true } });
    expect(updateManyAndReturn).toHaveBeenCalledWith({
      where: { ...guard, occ: 4 },
      data: {
        date_modified: 'now',
        metadata: { form: { ...stamp, resumeStep: { index: 2, version: 1 } } },
        occ: { increment: 1 },
      },
    });
  });

  it('keeps answers another save wrote after the first read', async () => {
    const questions = { research: 'lab' };
    const { tx, updateManyAndReturn } = txWith(
      [
        { metadata: { form: stamp }, occ: 4 },
        { metadata: { form: { ...stamp, questions } }, occ: 5 },
      ],
      [[], [{ id: 'sv_81c2' }]],
    );

    await dbUpdateDraftMetadata(tx, draft, { metadata: withStep });

    expect(updateManyAndReturn).toHaveBeenCalledTimes(2);
    expect(updateManyAndReturn).toHaveBeenLastCalledWith({
      where: { ...guard, occ: 5 },
      data: {
        date_modified: expect.any(String),
        metadata: { form: { ...stamp, questions, resumeStep: { index: 2, version: 1 } } },
        occ: { increment: 1 },
      },
    });
  });

  it('refuses a draft that was submitted or moved to another work version', async () => {
    const { tx, updateManyAndReturn } = txWith([null], []);

    await expect(dbUpdateDraftMetadata(tx, draft, { metadata: withStep })).rejects.toMatchObject({
      status: 400,
      statusText: 'This submission is no longer a draft',
    });
    expect(updateManyAndReturn).not.toHaveBeenCalled();
  });

  it('gives up after five saves in a row beat it', async () => {
    const row = { metadata: { form: stamp }, occ: 4 };
    const { tx, updateManyAndReturn } = txWith([row, row, row, row, row], []);

    expect(await dbUpdateDraftMetadata(tx, draft, { metadata: withStep })).toBeNull();
    expect(updateManyAndReturn).toHaveBeenCalledTimes(5);
  });
});

describe('saveDraftMetadata', () => {
  it('asks the author to reload after five saves in a row beat it', async () => {
    const row = { metadata: { form: stamp }, occ: 4 };
    const { tx } = txWith([row, row, row, row, row], []);
    mockGetPrismaClient.mockResolvedValue({
      $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    });

    expect(await saveDraftMetadata(draft, { metadata: withStep })).toEqual({
      ok: false,
      message: 'This draft changed while you were saving. Reload the page and try again.',
    });
  });

  it('asks the author to reload, and rolls back, when the write that goes with it is beaten', async () => {
    const { tx } = txWith([{ metadata: { form: stamp }, occ: 4 }], [[{ id: 'sv_81c2' }]]);
    const $transaction = vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx));
    mockGetPrismaClient.mockResolvedValue({ $transaction });

    const saved = await saveDraftMetadata(draft, {
      metadata: withStep,
      inTransaction: async () => false,
    });

    expect(saved).toEqual({
      ok: false,
      message: 'This draft changed while you were saving. Reload the page and try again.',
    });
    await expect($transaction.mock.results[0].value).rejects.toThrow();
  });

  it('saves when the write lands', async () => {
    const { tx } = txWith([{ metadata: { form: stamp }, occ: 4 }], [[{ id: 'sv_81c2' }]]);
    mockGetPrismaClient.mockResolvedValue({
      $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    });

    expect(await saveDraftMetadata(draft, { metadata: withStep })).toEqual({ ok: true });
  });
});
