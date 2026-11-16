/* eslint-disable import/no-extraneous-dependencies */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { dbCreateSite } from './create.server.js';
import type { Context } from '../../context.server.js';

const { siteCreate, collectionCreate } = vi.hoisted(() => ({
  siteCreate: vi.fn(),
  collectionCreate: vi.fn(),
}));

vi.mock('../../prisma.server.js', () => ({
  getPrismaClient: async () => ({
    site: { findUnique: async () => null },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({ site: { create: siteCreate }, collection: { create: collectionCreate } }),
  }),
}));

const ctx = {
  asBaseUrl: (path: string) => path,
  sendSlackNotification: async () => undefined,
  trackEvent: async () => undefined,
  analytics: { flush: async () => undefined },
} as unknown as Context;

const siteConfig = {
  name: 'test-site',
  title: 'Test Site',
  private: false,
  external: true,
  default_workflow: 'SIMPLE',
} as any;

const collection = {
  name: 'notes',
  slug: 'notes',
  workflow: 'SIMPLE',
  kinds: ['note'],
  content: { title: 'Notes', description: 'Some notes' },
  open: true,
  default: true,
};

describe('dbCreateSite', () => {
  beforeEach(() => {
    collectionCreate.mockReset();
    siteCreate.mockReset();
    siteCreate.mockImplementation(async ({ data }) => ({
      ...data,
      submissionKinds: data.submissionKinds.create,
      domains: [],
    }));
  });

  test('keeps a site open when its config says so', async () => {
    await dbCreateSite(ctx, {
      siteConfig: { ...siteConfig, restricted: false },
      kinds: [{ name: 'note', default: true, checks: [] }],
      collections: [collection],
    });

    expect(siteCreate.mock.calls[0][0].data.restricted).toBe(false);
  });

  test('restricts a site whose config does not say', async () => {
    await dbCreateSite(ctx, {
      siteConfig: { ...siteConfig },
      kinds: [{ name: 'note', default: true, checks: [] }],
      collections: [collection],
    });

    expect(siteCreate.mock.calls[0][0].data.restricted).toBe(true);
  });

  test('keeps the workflows a private site is given', async () => {
    await dbCreateSite(ctx, {
      siteConfig: { ...siteConfig, private: true, default_workflow: 'TEST_WORKFLOW' },
      kinds: [{ name: 'note', default: true, checks: [] }],
      collections: [{ ...collection, workflow: 'TEST_WORKFLOW' }],
    });

    expect(siteCreate.mock.calls[0][0].data.default_workflow).toBe('TEST_WORKFLOW');
    expect(collectionCreate.mock.calls[0][0].data.workflow).toBe('TEST_WORKFLOW');
  });

  test('takes a kind title and description from its content', async () => {
    await dbCreateSite(ctx, {
      siteConfig: { ...siteConfig },
      kinds: [
        {
          name: 'note',
          content: { title: 'Note', description: 'A short note' },
          default: true,
          checks: [],
        },
      ],
      collections: [collection],
    });

    expect(siteCreate.mock.calls[0][0].data.submissionKinds.create[0].content).toEqual({
      title: 'Note',
      description: 'A short note',
    });
  });
});
