/* eslint-disable import/no-extraneous-dependencies */
/**
 * Against the seeded test database (journals_test; runs in the `E2E · scms` integration
 * step after `test:db:reset`): the scope helpers against `authorize()` for every seeded user.
 * The seed must show no unexplained difference; ADMIN users differ only through the bypass and the
 * submissions service account only as itself. The run is read-only, in the library and in Postgres.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, test } from 'vitest';
import { SystemRole } from '@curvenote/scms-db';
import { app } from '@curvenote/scms-core';
import {
  AccessDiffWriteRefused,
  getConfig,
  getPrismaClient,
  runAccessDiff,
  type AccessDiffRow,
  type AccessDiffSummary,
} from '@curvenote/scms-server';
import { runAccessDiffWithHooks } from '@curvenote/scms-server/testing';

const CURVENOTE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
const TSX = path.join(CURVENOTE_ROOT, 'node_modules', '.bin', 'tsx');
/** The seed's platform-admin user (USER with the `platform-admin` custom role). */
const PLATFORM_ADMIN_ID = '3gb5jtpcLuZLAqO2cYEgvmrymlN2';

const tmp = mkdtempSync(path.join(tmpdir(), 'access-diff-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

async function run(opts: Parameters<typeof runAccessDiff>[1] = {}) {
  const prisma = await getPrismaClient();
  const config = await getConfig();
  const rows: AccessDiffRow[] = [];
  const summary: AccessDiffSummary = await runAccessDiff(
    prisma,
    { serviceAccountId: config.api.submissionsServiceAccount?.id, ...opts },
    (row) => rows.push(row),
  );
  return { rows, summary };
}

describe('access diff over the seeded test database', () => {
  test('the seeded database has no unexplained difference', async () => {
    const { rows, summary } = await run();
    expect(summary.users).toBeGreaterThan(0);
    expect(summary.checks).toBeGreaterThan(0);
    expect(rows.filter((r) => r.reason === 'unexplained')).toEqual([]);
    expect(summary.byReason.unexplained).toBe(0);
    // Printed as a baseline to compare against
    console.log(
      'access diff (seed): by system role × reason',
      JSON.stringify(summary.bySystemRole),
    );
  }, 120_000);

  test('seeded ADMIN users show admin_bypass and nothing else', async () => {
    const prisma = await getPrismaClient();
    const admins = await prisma.user.findMany({
      where: { system_role: SystemRole.ADMIN },
      select: { id: true },
    });
    expect(admins.length).toBeGreaterThan(0);
    const { rows } = await run({ userIds: admins.map((u) => u.id) });
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((r) => r.reason))).toEqual(new Set(['admin_bypass']));
  }, 120_000);

  test('the seeded platform-admin user shows no difference on app:platform:admin', async () => {
    const { rows, summary } = await run({ userIds: [PLATFORM_ADMIN_ID] });
    expect(summary.users).toBe(1);
    expect(rows.filter((r) => r.check.scope === app.platform.admin)).toEqual([]);
  }, 120_000);

  test('the run is read-only', async () => {
    const prisma = await getPrismaClient();
    const hooked = (onTransaction: (tx: unknown, raw: unknown) => Promise<unknown>) =>
      runAccessDiffWithHooks(prisma, { userIds: [PLATFORM_ADMIN_ID] }, () => {}, {
        onTransaction,
      });
    // Through the client the run reads with: refused before it reaches Postgres
    await expect(
      hooked((tx) =>
        (tx as any).user.update({
          where: { id: PLATFORM_ADMIN_ID },
          data: { display_name: 'x' },
        }),
      ),
    ).rejects.toBeInstanceOf(AccessDiffWriteRefused);
    // Straight to the transaction: Postgres refuses it (SET TRANSACTION READ ONLY)
    await expect(
      hooked((_tx, raw) =>
        (raw as any).$executeRawUnsafe(
          `UPDATE "User" SET display_name = display_name WHERE id = '${PLATFORM_ADMIN_ID}'`,
        ),
      ),
    ).rejects.toThrow(/read-only transaction/);
  }, 120_000);

  test('the CLI writes JSON lines and a summary and exits 0', () => {
    const out = path.join(tmp, 'diff.jsonl');
    const result = spawnSync(TSX, ['scripts/auth/access-diff.mts', '--out', out], {
      cwd: CURVENOTE_ROOT,
      env: process.env,
      encoding: 'utf8',
      timeout: 120_000,
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toMatch(/system role/i);
    const lines = readFileSync(out, 'utf8').split('\n').filter(Boolean);
    for (const line of lines) {
      const row = JSON.parse(line);
      expect(row).toHaveProperty('user_id');
      expect(row).toHaveProperty('reason');
      expect(line).not.toMatch(/@/);
    }
  }, 150_000);
});
