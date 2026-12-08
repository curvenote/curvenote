import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import yaml from 'js-yaml';
import { readSigningKeys } from '@curvenote/scms-server';
import { copyToClipboard, defaultKid, generateKey, parseArgs, runKeygen } from './peer-keygen.mjs';

function tempFile(content) {
  const file = path.join(mkdtempSync(path.join(tmpdir(), 'peer-keygen-')), 'secrets.yml');
  if (content != null) {
    writeFileSync(file, content);
  }
  return file;
}

test('--stdio prints a snippet readSigningKeys accepts', async () => {
  const output = await runKeygen({ kid: 'dev-2026-11', stdio: true });
  const config = yaml.load(output);
  const keys = readSigningKeys({ api: config.api });
  assert.equal(keys.current, 'dev-2026-11');
  assert.equal(keys.keys.length, 1);
  assert.equal(keys.keys[0].kty, 'OKP');
  assert.equal(keys.keys[0].crv, 'Ed25519');
});

test('default copies the block to the clipboard and prints no key', async (t) => {
  const copied = [];
  const info = t.mock.method(console, 'error', () => {});
  const output = await runKeygen({ kid: 'dev-2026-11', copy: (text) => copied.push(text) });
  assert.equal(output, '');
  assert.equal(copied.length, 1);
  const keys = readSigningKeys({ api: yaml.load(copied[0]).api });
  assert.equal(keys.current, 'dev-2026-11');
  assert.equal(info.mock.callCount(), 1);
  const message = info.mock.calls[0].arguments[0];
  assert.match(message, /Copied an api\.signingKeys block \(key "dev-2026-11"\)/);
  assert.ok(!message.includes(keys.keys[0].d));
});

test('--stdio does not touch the clipboard', async () => {
  const output = await runKeygen({
    kid: 'k',
    stdio: true,
    copy: () => assert.fail('copy was called'),
  });
  assert.match(output, /signingKeys/);
});

test('copyToClipboard fails with a --stdio hint when no tool exists', () => {
  const original = process.env.PATH;
  process.env.PATH = '';
  try {
    assert.throws(() => copyToClipboard('x', 'linux'), /--stdio/);
  } finally {
    process.env.PATH = original;
  }
});

test('--write with --stdio is a usage error', async () => {
  assert.throws(() => parseArgs(['--write', 'f.yml', '--stdio']), /cannot be used together/);
  await assert.rejects(runKeygen({ write: 'f.yml', stdio: true }), /cannot be used together/);
});

test('--write adds a second key and keeps current', async () => {
  const file = tempFile('app:\n  name: keep-me\napi:\n  url: https://a.example\n');
  await runKeygen({ kid: 'first', write: file });
  await runKeygen({ kid: 'second', write: file });
  const config = yaml.load(readFileSync(file, 'utf8'));
  assert.equal(config.app.name, 'keep-me');
  assert.equal(config.api.url, 'https://a.example');
  assert.equal(config.api.signingKeys.current, 'first');
  assert.deepEqual(
    config.api.signingKeys.keys.map((k) => k.kid),
    ['first', 'second'],
  );
  assert.ok(readSigningKeys(config));
});

test('--write sets current when the file has no keys', async () => {
  const file = tempFile('api:\n  url: https://a.example\n');
  await runKeygen({ kid: 'only', write: file });
  const config = yaml.load(readFileSync(file, 'utf8'));
  assert.equal(config.api.signingKeys.current, 'only');
});

test('--write creates the file path api.signingKeys in an empty file', async () => {
  const file = tempFile('');
  await runKeygen({ kid: 'only', write: file });
  assert.ok(readSigningKeys(yaml.load(readFileSync(file, 'utf8'))));
});

test('--write refuses a kid that already exists', async () => {
  const file = tempFile(null);
  await runKeygen({ kid: 'same', write: file });
  await assert.rejects(runKeygen({ kid: 'same', write: file }), /already exists/);
});

test('default kid comes from the origin host or falls back to dev', () => {
  const now = new Date('2026-03-09T12:00:00Z');
  assert.equal(
    defaultKid({ origin: 'https://scms.example.org:8443', now }),
    'scms.example.org-2026-03',
  );
  assert.equal(defaultKid({ now }), 'dev-2026-03');
});

test('parseArgs reads kid, origin and write', () => {
  assert.deepEqual(parseArgs(['--kid', 'k', '--origin', 'https://a.b', '--write', 'f.yml']), {
    kid: 'k',
    origin: 'https://a.b',
    write: 'f.yml',
  });
});

test('parseArgs reads --stdio as a flag without a value', () => {
  assert.deepEqual(parseArgs(['--stdio', '--kid', 'k']), { stdio: true, kid: 'k' });
  assert.throws(() => parseArgs(['--kid']), /Usage/);
  assert.throws(() => parseArgs(['--nope']), /Usage/);
});

test('generateKey makes an Ed25519 private JWK', () => {
  const key = generateKey('k1');
  assert.equal(key.kid, 'k1');
  assert.equal(key.kty, 'OKP');
  assert.equal(key.crv, 'Ed25519');
  assert.ok(key.x && key.d);
});

test(
  '--write creates a new file readable only by its owner',
  { skip: process.platform === 'win32' },
  async () => {
    const file = tempFile(null);
    await runKeygen({ kid: 'k', write: file });
    assert.equal(statSync(file).mode & 0o777, 0o600);
  },
);

test('--write warns on stderr when the file had comments', async (t) => {
  const file = tempFile('# keep me\napi:\n  url: https://a.example\n');
  const warn = t.mock.method(console, 'error', () => {});
  await runKeygen({ kid: 'k', write: file });
  assert.equal(warn.mock.callCount(), 1);
  assert.match(warn.mock.calls[0].arguments[0], /Comments in .* were not kept/);
});
