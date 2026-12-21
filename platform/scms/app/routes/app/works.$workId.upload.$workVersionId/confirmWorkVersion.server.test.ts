/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as ScmsCore from '@curvenote/scms-core';

const {
  workVersionFindUnique,
  workVersionUpdate,
  safeWorkVersionJsonUpdate,
  updateWorkVersionAuthorMetadata,
  materializeSelectedThumbnail,
} = vi.hoisted(() => ({
  workVersionFindUnique: vi.fn(),
  workVersionUpdate: vi.fn(),
  safeWorkVersionJsonUpdate: vi.fn(),
  updateWorkVersionAuthorMetadata: vi.fn(),
  materializeSelectedThumbnail: vi.fn(),
}));

vi.mock('@curvenote/scms-server', () => ({
  dbGetUserWorkRoles: vi.fn(async () => []),
  userHasScope: () => false,
  userHasWorkScope: () => true,
  getPrismaClient: async () => ({
    workVersion: { findUnique: workVersionFindUnique, update: workVersionUpdate },
  }),
  safeWorkVersionJsonUpdate,
  makeDefaultWorkVersionMetadata: () => ({}),
  enqueueAndDispatchJob: vi.fn(),
  updateWorkVersionAuthorMetadata,
}));
vi.mock('@curvenote/scms-core', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsCore>();
  return { ...actual, loadCheckMaintenanceByServiceIds: vi.fn(async () => ({})) };
});
vi.mock('@vercel/functions', () => ({ waitUntil: vi.fn() }));
vi.mock('./docPreview.server', () => ({
  deletePreviewArtifactsForVersion: vi.fn(async () => undefined),
  persistThumbnailListingForVersion: vi.fn(async () => undefined),
  materializeSelectedThumbnail,
}));
const serverExtensions = vi.hoisted((): unknown[] => []);
vi.mock('../../../extensions/server', () => ({ extensions: serverExtensions }));

import { confirmWorkVersion } from './confirmWorkVersion.server';

const ctx = {
  user: { id: 'u_wang' },
  $config: {},
  trackEvent: vi.fn(),
  analytics: { flush: vi.fn() },
} as never;
const ids = { workId: 'w_4f2a', workVersionId: 'wv_9e04' };
const seeded = {
  files: { 'sv_81c2/table-s1.xlsx': { path: 'sv_81c2/table-s1.xlsx' } },
  checks: { enabled: [] },
};

beforeEach(() => {
  vi.clearAllMocks();
  serverExtensions.length = 0;
  workVersionFindUnique.mockResolvedValue({ id: 'wv_9e04', metadata: seeded });
  workVersionUpdate.mockResolvedValue({ id: 'wv_9e04', cdn: 'cdn://prv', metadata: seeded });
});

describe('confirmWorkVersion with no input', () => {
  it('confirms the version without writing its authors', async () => {
    const confirmed = await confirmWorkVersion(ctx, ids, {});
    expect(confirmed).toEqual({ ok: true, dispatchedChecks: [] });
    expect(workVersionUpdate).toHaveBeenCalledTimes(1);
    const { data } = workVersionUpdate.mock.calls[0][0];
    expect(data.draft).toBe(false);
    expect(data).not.toHaveProperty('authors');
    expect(updateWorkVersionAuthorMetadata).not.toHaveBeenCalled();
  });

  it('runs no thumbnail work', async () => {
    await confirmWorkVersion(ctx, ids, {});
    expect(materializeSelectedThumbnail).not.toHaveBeenCalled();
  });

  it('keeps the checks the seeded metadata enabled, which is none', async () => {
    await confirmWorkVersion(ctx, ids, {});
    const [workVersionId, update] = safeWorkVersionJsonUpdate.mock.calls[0];
    expect(workVersionId).toBe('wv_9e04');
    expect(update(seeded).checks).toEqual({ enabled: [] });
  });
});

describe('confirmWorkVersion with a check the user may not be offered', () => {
  it('does not dispatch it, and drops it from the enabled checks', async () => {
    const gated = {
      id: 'example-gated',
      name: 'Gated',
      description: 'Gated',
      scopes: ['ext:example:read'],
      sectionHeaderComponent: () => null,
      sectionActivityComponent: () => null,
      handleAction: vi.fn(async () => ({ success: true })),
    };
    serverExtensions.push({
      id: 'example-ext',
      name: 'Example',
      description: 'Example',
      registerNavigation: () => [],
      getChecks: () => [gated],
    });
    const metadata = { ...seeded, checks: { enabled: ['example-gated'] } };
    workVersionFindUnique.mockResolvedValue({ id: 'wv_9e04', metadata });
    const withChecks = {
      ...(ctx as object),
      $config: { app: { extensions: { 'example-ext': { checks: true } } } },
    } as never;

    const confirmed = await confirmWorkVersion(withChecks, ids, {});

    expect(confirmed).toEqual({ ok: true, dispatchedChecks: [] });
    expect(gated.handleAction).not.toHaveBeenCalled();
    const [, update] = safeWorkVersionJsonUpdate.mock.calls[0];
    expect(update(metadata).checks).toEqual({ enabled: [] });
  });
});
