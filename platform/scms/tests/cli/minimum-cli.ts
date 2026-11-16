import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CURVENOTE_CLIENT_MINIMUM_VERSION, getConfig } from '@curvenote/scms-server';
import { signSteveToken } from './token.js';

// The oldest CLI the SCMS still accepts, from npm, against this SCMS, with checks that change
// nothing on the server.
const { api } = await getConfig();
const token = await signSteveToken(api);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cli-minimum-'));
fs.writeFileSync(path.join(dir, 'index.md'), '');
const cli = `curvenote@${CURVENOTE_CLIENT_MINIMUM_VERSION}`;
console.log(`Running ${cli} from npm in ${dir}`);

for (const args of [['--version'], ['auth', 'check'], ['init', '-y'], ['works', 'list']]) {
  const run = spawnSync('npx', ['--yes', cli, ...args], {
    cwd: dir,
    env: { ...process.env, CURVENOTE_TOKEN: token },
    stdio: 'inherit',
  });
  assert.equal(run.status, 0, `curvenote ${args.join(' ')} exited with ${run.status}`);
  console.log(`✓ curvenote ${args.join(' ')}`);
}
