/* eslint-disable import/no-extraneous-dependencies */
/**
 * A check run's `notify_secret_hash` never leaves the server. The Prisma
 * client omits it from every `CheckServiceRun` it returns (a find, an update, a create, a nested
 * include), so no DTO or loader can pass it on by accident; only a query that selects it by name
 * (the notify capability check) reads it.
 */
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { getPrismaClient } from '@curvenote/scms-server';

const RUN_ID = 'notify-secret-omit-test-run';
const NOW = '2026-01-01T00:00:00.000Z';
const HASH = 'a'.repeat(64);
let workVersionId: string;

beforeAll(async () => {
  const prisma = await getPrismaClient();
  const version = await prisma.workVersion.findFirst({ select: { id: true } });
  if (!version) throw new Error('the test seed has no work version');
  workVersionId = version.id;
  await prisma.checkServiceRun.deleteMany({ where: { id: RUN_ID } });
});

afterAll(async () => {
  const prisma = await getPrismaClient();
  await prisma.checkServiceRun.deleteMany({ where: { id: RUN_ID } });
});

describe('notify_secret_hash is omitted from every CheckServiceRun the client returns', () => {
  test('create, find, findMany, update and a nested include leave it out; a select by name reads it', async () => {
    const prisma = await getPrismaClient();
    const created = await prisma.checkServiceRun.create({
      data: {
        id: RUN_ID,
        date_created: NOW,
        date_modified: NOW,
        kind: 'test-check',
        work_version_id: workVersionId,
        notify_secret_hash: HASH,
      },
    });
    expect(created).not.toHaveProperty('notify_secret_hash');

    const found = await prisma.checkServiceRun.findUnique({ where: { id: RUN_ID } });
    expect(found).not.toBeNull();
    expect(found).not.toHaveProperty('notify_secret_hash');

    const many = await prisma.checkServiceRun.findMany({ where: { id: RUN_ID } });
    expect(many).toHaveLength(1);
    expect(many[0]).not.toHaveProperty('notify_secret_hash');

    const updated = await prisma.checkServiceRun.update({
      where: { id: RUN_ID },
      data: { date_modified: NOW },
    });
    expect(updated).not.toHaveProperty('notify_secret_hash');

    const version = await prisma.workVersion.findUnique({
      where: { id: workVersionId },
      include: { checkServiceRuns: { where: { id: RUN_ID } } },
    });
    expect(version?.checkServiceRuns).toHaveLength(1);
    expect(version?.checkServiceRuns[0]).not.toHaveProperty('notify_secret_hash');

    const selected = await prisma.checkServiceRun.findUnique({
      where: { id: RUN_ID },
      select: { notify_secret_hash: true },
    });
    expect(selected).toEqual({ notify_secret_hash: HASH });
  });
});
