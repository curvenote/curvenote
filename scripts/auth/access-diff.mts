/* eslint-disable import/no-extraneous-dependencies */
/**
 * Access diff: for every user in the database, each check where the scope helpers (in bypass mode)
 * and `authorize()` disagree, with the reason. Read-only: it reaches the database only through
 * `runAccessDiff`, which reads each batch of users in its own `SET TRANSACTION READ ONLY`
 * transaction and refuses any write, over a connection opened with
 * `default_transaction_read_only=on` (a Postgres startup option: use a direct connection string,
 * since a transaction pooler may refuse it).
 *
 *   bun run auth:access-diff -- --out <file.jsonl> [--users id,id]
 *     [--sites name,name] [--batch-size N] [--work-sample N] [--service-account <user id>]
 *     [--fail-on-unexplained]
 *
 * --sites limits the site checks to those sites; --batch-size sets the users per transaction
 * (default 200). Database from DATABASE_URL. Writes one JSON line per difference to --out and prints the summary
 * (system role × reason). Output holds user ids, never emails or names. Exit 1 on an error, or
 * with --fail-on-unexplained when any difference is `unexplained`. Pass the submissions service
 * account (`api.submissionsServiceAccount.id`) with --service-account so its bypass reads
 * `service_account` rather than `admin_bypass`.
 */
import { createWriteStream } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { getLowLevelPrismaClient } from '@curvenote/scms-db';
import {
  runAccessDiff,
  type AccessDiffSummary,
} from '../../packages/scms-server/src/backend/accessDiff.server.js';

export type AccessDiffArgs = {
  out: string;
  userIds?: string[];
  sites?: string[];
  batchSize?: number;
  workSample?: number;
  serviceAccountId?: string;
  failOnUnexplained: boolean;
};

const REASONS = [
  'admin_bypass',
  'service_account',
  'system_role_all_grant',
  'custom_role_all_grant',
  'anon_role_grant',
  'unexplained',
] as const;

export function parseAccessDiffArgs(argv: string[]): AccessDiffArgs {
  const args: Partial<AccessDiffArgs> & { failOnUnexplained: boolean } = {
    failOnUnexplained: false,
  };
  const value = (i: number, flag: string) => {
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) throw new Error(`${flag} needs a value`);
    return next;
  };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    switch (flag) {
      case '--':
        break;
      case '--out':
        args.out = value(i, flag);
        i += 1;
        break;
      case '--users':
        args.userIds = value(i, flag)
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean);
        i += 1;
        break;
      case '--sites':
        args.sites = value(i, flag)
          .split(',')
          .map((name) => name.trim())
          .filter(Boolean);
        i += 1;
        break;
      case '--batch-size': {
        const n = Number(value(i, flag));
        if (!Number.isInteger(n) || n < 1) {
          throw new Error('--batch-size must be a whole number, 1 or more');
        }
        args.batchSize = n;
        i += 1;
        break;
      }
      case '--work-sample': {
        const n = Number(value(i, flag));
        if (!Number.isInteger(n) || n < 0) {
          throw new Error('--work-sample must be a whole number, 0 or more');
        }
        args.workSample = n;
        i += 1;
        break;
      }
      case '--service-account':
        args.serviceAccountId = value(i, flag);
        i += 1;
        break;
      case '--fail-on-unexplained':
        args.failOnUnexplained = true;
        break;
      default:
        throw new Error(`Unknown option ${flag}`);
    }
  }
  if (!args.out) throw new Error('--out <file.jsonl> is required');
  return args as AccessDiffArgs;
}

/**
 * The connection string with `default_transaction_read_only=on` added to its `options` startup
 * parameter (kept beside any options it already has): every transaction on the connection is read
 * only, whatever runs on it.
 */
export function readOnlyDatabaseUrl(url: string): string {
  const parsed = new URL(url);
  const setting = '-c default_transaction_read_only=on';
  const existing = parsed.searchParams.get('options');
  parsed.searchParams.set('options', existing ? `${existing} ${setting}` : setting);
  return parsed.toString();
}

/** The summary as a plain-text table: one line per system role, one column per reason. */
export function formatSummary(summary: AccessDiffSummary): string {
  const header = ['system role', ...REASONS];
  const rows = Object.entries(summary.bySystemRole)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([role, counts]) => [role, ...REASONS.map((reason) => String(counts[reason] ?? 0))]);
  rows.push(['(all)', ...REASONS.map((reason) => String(summary.byReason[reason] ?? 0))]);
  const widths = header.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (cells: string[]) => cells.map((c, i) => c.padEnd(widths[i])).join('  ');
  return [
    `users ${summary.users}, checks ${summary.checks}, differences ${summary.differences}`,
    line(header),
    ...rows.map(line),
  ].join('\n');
}

async function main() {
  const args = parseAccessDiffArgs(process.argv.slice(2));
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const prisma = await getLowLevelPrismaClient(readOnlyDatabaseUrl(databaseUrl));
  const out = createWriteStream(args.out, { encoding: 'utf8' });
  try {
    const summary = await runAccessDiff(
      prisma,
      {
        userIds: args.userIds,
        sites: args.sites,
        batchSize: args.batchSize,
        workSample: args.workSample,
        serviceAccountId: args.serviceAccountId,
      },
      (row) => out.write(`${JSON.stringify(row)}\n`),
    );
    console.log(formatSummary(summary));
    if (args.failOnUnexplained && summary.byReason.unexplained > 0) {
      console.error(`${summary.byReason.unexplained} unexplained difference(s)`);
      process.exitCode = 1;
    }
  } finally {
    await new Promise<void>((resolve) => out.end(resolve));
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
