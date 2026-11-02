import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dump, load } from 'js-yaml';
import { uuidv7 } from 'uuidv7';
import { getLowLevelPrismaClient } from '@curvenote/scms-db';
import { createUserToken, getConfig } from '@curvenote/scms-server';
import type { MySubmissionsListingDTO } from '@curvenote/common';

const CURVENOTE_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const CLI = path.join(CURVENOTE_ROOT, 'packages/curvenote/dist/curvenote.cjs');
const EXAMPLE = path.join(CURVENOTE_ROOT, '../examples/textonly-article');
const STEVE_ID = '17WdmI3lFHfXjIiWY56FSbxYRkS2';
const SITE = 'science';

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

async function signSteveToken(api: AppConfig['api']): Promise<string> {
  const prisma = await getLowLevelPrismaClient();
  const user = await prisma.user.findUniqueOrThrow({ where: { id: STEVE_ID } });
  const token = await prisma.userToken.findFirstOrThrow({ where: { user_id: STEVE_ID } });
  await prisma.$disconnect();
  return createUserToken(
    user,
    token.id,
    api.userTokenAudience,
    api.userTokenIssuer,
    token.description,
    api.tokenConfigUrl,
    api.jwtSigningSecret,
  );
}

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

const { api } = await getConfig();
const token = await signSteveToken(api);
const { dir, key } = copyExampleWithFreshKey();
console.log(`Submitting ${dir} with work key ${key}`);

let firstSubmissionId: string | undefined;
for (const { name, flags, expected } of cases) {
  const run = spawnSync(
    process.execPath,
    [CLI, 'submit', SITE, '--collection', 'articles', '--kind', 'Original', '--yes', ...flags],
    { cwd: dir, env: { ...process.env, CURVENOTE_TOKEN: token }, stdio: 'inherit' },
  );
  assert.equal(run.status, 0, `${name}: curvenote submit exited with ${run.status}`);

  const items = await listSubmissions({ api, userToken: token, key });
  const actual = items.map(({ status, num_versions }) => ({
    draft: status === 'INCOMPLETE',
    versions: num_versions,
  }));
  assert.deepEqual(actual, expected, `${name}: got ${JSON.stringify(actual)}`);

  firstSubmissionId ??= items[0].id;
  assert.equal(items[0].id, firstSubmissionId, `${name}: the first submission changed`);
  const workIds = new Set(items.map(({ active_version }) => active_version.work_id));
  assert.equal(workIds.size, 1, `${name}: submissions are on more than one work`);
  console.log(`✓ ${name}`);
}
