import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dump, load } from 'js-yaml';
import { uuidv7 } from 'uuidv7';
import { getConfig } from '@curvenote/scms-server';
import { getLowLevelPrismaClient, SiteRole } from '@curvenote/scms-db';
import type { MySubmissionsListingDTO } from '@curvenote/common';
import { createUser, signUserToken } from './token.js';

const CURVENOTE_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const CLI = path.join(CURVENOTE_ROOT, 'packages/curvenote/dist/curvenote.cjs');
const EXAMPLE = path.join(CURVENOTE_ROOT, '../examples/textonly-article');

/** science restricts submissions to its members; Open Journal takes them from anyone. */
const RESTRICTED_SITE = 'science';
const OPEN_SITE = 'open-journal';

type SubmissionShape = { draft: boolean; versions: number };

type SmokeCase = { name: string; flags: string[]; expected: SubmissionShape[] };

const cases: SmokeCase[] = [
  { name: 'new submission', flags: [], expected: [{ draft: false, versions: 1 }] },
  { name: 'resubmission of the same work', flags: [], expected: [{ draft: false, versions: 2 }] },
  {
    name: '--draft submission',
    flags: ['--draft'],
    expected: [
      { draft: false, versions: 2 },
      { draft: true, versions: 1 },
    ],
  },
  {
    name: 'resubmission after a draft',
    flags: [],
    expected: [
      { draft: false, versions: 3 },
      { draft: true, versions: 1 },
    ],
  },
];

type ProjectYml = { project: { id: string } };

function copyExampleWithFreshKey(): { dir: string; key: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cli-smoke-'));
  fs.cpSync(EXAMPLE, dir, { recursive: true });
  const ymlPath = path.join(dir, 'curvenote.yml');
  const yml = load(fs.readFileSync(ymlPath, 'utf8')) as ProjectYml;
  const key = uuidv7();
  yml.project.id = key;
  fs.writeFileSync(ymlPath, dump(yml));
  return { dir, key };
}

async function exchangeForSessionToken(api: AppConfig['api'], userToken: string): Promise<string> {
  const res = await fetch(api.userTokenAudience, {
    method: 'POST',
    headers: { Authorization: `Bearer ${userToken}` },
  });
  assert.equal(res.status, 200, `POST ${api.userTokenAudience} answered ${res.status}`);
  const { session } = (await res.json()) as { session: string };
  return session;
}

type ListSubmissionsArgs = { api: AppConfig['api']; userToken: string; key: string };

async function listSubmissions({ api, userToken, key }: ListSubmissionsArgs) {
  const session = await exchangeForSessionToken(api, userToken);
  const res = await fetch(`${api.url}/my/submissions?key=${key}&drafts=true`, {
    headers: { Authorization: `Bearer ${session}` },
  });
  assert.equal(res.status, 200, `GET /my/submissions answered ${res.status}`);
  const { items } = (await res.json()) as MySubmissionsListingDTO;
  return [...items].sort((a, b) => a.date_created.localeCompare(b.date_created));
}

function submit(dir: string, site: string, token: string, flags: string[]) {
  const run = spawnSync(
    process.execPath,
    [CLI, 'submit', site, '--collection', 'articles', '--kind', 'Original', '--yes', ...flags],
    { cwd: dir, env: { ...process.env, CURVENOTE_TOKEN: token }, encoding: 'utf8' },
  );
  process.stdout.write(run.stdout);
  process.stderr.write(run.stderr);
  return run;
}

/** Runs every case in turn on one fresh work, checking the submissions after each. */
async function runCases(api: AppConfig['api'], label: string, site: string, token: string) {
  const { dir, key } = copyExampleWithFreshKey();
  console.log(`\n=== ${label} → ${site}: submitting ${dir} with work key ${key}`);
  let firstSubmissionId: string | undefined;
  for (const { name, flags, expected } of cases) {
    const where = `${label} → ${site}, ${name}`;
    const run = submit(dir, site, token, flags);
    assert.equal(run.status, 0, `${where}: curvenote submit exited with ${run.status}`);

    const items = await listSubmissions({ api, userToken: token, key });
    const actual = items.map(({ status, num_versions }) => ({
      draft: status === 'INCOMPLETE',
      versions: num_versions,
    }));
    assert.deepEqual(actual, expected, `${where}: got ${JSON.stringify(actual)}`);

    firstSubmissionId ??= items[0].id;
    assert.equal(items[0].id, firstSubmissionId, `${where}: the first submission changed`);
    const workIds = new Set(items.map(({ active_version }) => active_version.work_id));
    assert.equal(workIds.size, 1, `${where}: submissions are on more than one work`);
    console.log(`✓ ${where}`);
  }
}

/** A user without the right to submit is turned away before anything is uploaded. */
async function expectRefused(api: AppConfig['api'], label: string, site: string, token: string) {
  const { dir, key } = copyExampleWithFreshKey();
  const where = `${label} → ${site}, refused`;
  console.log(`\n=== ${where}`);
  const run = submit(dir, site, token, []);
  assert.notEqual(run.status, 0, `${where}: curvenote submit succeeded`);
  assert.match(
    run.stdout + run.stderr,
    /permission to submit/,
    `${where}: refused for another reason`,
  );
  const items = await listSubmissions({ api, userToken: token, key });
  assert.equal(items.length, 0, `${where}: made ${items.length} submission(s)`);
  console.log(`✓ ${where}`);
}

const { api } = await getConfig();

// Seeded users are admins of every seeded site; the others are created here.
const accounts = [
  { label: 'site admin', id: '17WdmI3lFHfXjIiWY56FSbxYRkS2', mayUseRestricted: true },
  {
    label: 'site admin, platform admin',
    id: '3gb5jtpcLuZLAqO2cYEgvmrymlN2',
    mayUseRestricted: true,
  },
  { label: 'system admin', id: 'mVkwApbQbKQ0ClO9A8ixYOP74JV2', mayUseRestricted: true },
  {
    label: 'site submitter',
    id: await createUser('submitter', { siteName: RESTRICTED_SITE, role: SiteRole.SUBMITTER }),
    mayUseRestricted: true,
  },
  { label: 'author, no site role', id: await createUser('author'), mayUseRestricted: false },
];
const tokens = await Promise.all(accounts.map(({ id }) => signUserToken(api, id)));
await (await getLowLevelPrismaClient()).$disconnect();

for (const [i, { label, mayUseRestricted }] of accounts.entries()) {
  if (mayUseRestricted) await runCases(api, label, RESTRICTED_SITE, tokens[i]);
  else await expectRefused(api, label, RESTRICTED_SITE, tokens[i]);
  await runCases(api, label, OPEN_SITE, tokens[i]);
}
