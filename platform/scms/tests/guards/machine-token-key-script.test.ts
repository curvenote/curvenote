/* eslint-disable import/no-extraneous-dependencies */
/**
 * the key generator CLI (scripts/auth/machine-token-key.mts) writes a new
 * Ed25519 private key to `--out` with mode 0600, refuses to overwrite a file, and prints the kid,
 * the public PEM and the thumbprint, never the private key. The key itself is
 * `generateMachineTokenKey`'s, tested in scms-server (tests/machine-tokens/keygen.test.ts).
 */
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createPrivateKey, createPublicKey } from 'node:crypto';
import { afterAll, describe, expect, test } from 'vitest';
import { CURVENOTE_DIR } from './routeSources';
import {
  parseMachineTokenKeyArgs,
  writeMachineTokenKey,
} from '../../../../scripts/auth/machine-token-key.mjs';

const dir = mkdtempSync(path.join(tmpdir(), 'machine-token-key-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('machine-token-key script', () => {
  test('is wired as auth:machine-token-key in curvenote/package.json', () => {
    const pkg = JSON.parse(readFileSync(path.join(CURVENOTE_DIR, 'package.json'), 'utf8'));
    expect(pkg.scripts['auth:machine-token-key']).toBe('tsx ./scripts/auth/machine-token-key.mts');
  });

  test('--out is required; --kid is optional', () => {
    expect(parseMachineTokenKeyArgs(['--out', 'key.pem'])).toEqual({ out: 'key.pem' });
    expect(parseMachineTokenKeyArgs(['--kid', 'k-1', '--out', 'key.pem'])).toEqual({
      kid: 'k-1',
      out: 'key.pem',
    });
    expect(() => parseMachineTokenKeyArgs([])).toThrow(/--out/);
    expect(() => parseMachineTokenKeyArgs(['--kid', 'k-1'])).toThrow(/--out/);
    expect(() => parseMachineTokenKeyArgs(['--out'])).toThrow(/--out/);
    expect(() => parseMachineTokenKeyArgs(['--out', 'a', '--what', 'b'])).toThrow(/--what/);
  });

  test('writes the private key with mode 0600 and prints kid, public PEM and thumbprint, never the private key', () => {
    const out = path.join(dir, 'new.pem');
    const printed = writeMachineTokenKey({ kid: 'k-2027-01', out });
    const privateKeyPem = readFileSync(out, 'utf8');
    expect(statSync(out).mode & 0o777).toBe(0o600);
    expect(privateKeyPem).toContain('BEGIN PRIVATE KEY');
    const publicKeyPem = createPublicKey(createPrivateKey(privateKeyPem))
      .export({ type: 'spki', format: 'pem' })
      .toString();
    expect(printed).toContain('k-2027-01');
    expect(printed).toContain(publicKeyPem.trim());
    expect(printed).toMatch(/thumbprint/i);
    expect(printed).not.toContain('PRIVATE KEY');
    const body = privateKeyPem
      .split('\n')
      .filter((line) => line && !line.startsWith('-----'))
      .join('');
    expect(printed).not.toContain(body);
  });

  test('refuses to overwrite a file', () => {
    const out = path.join(dir, 'existing.pem');
    writeFileSync(out, 'keep me');
    expect(() => writeMachineTokenKey({ out })).toThrow();
    expect(readFileSync(out, 'utf8')).toBe('keep me');
  });
});
