#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';

const USAGE = `Usage: peer-keygen.mjs [--kid <kid>] [--origin <url>] [--write <secrets.yml> | --stdio]`;

export function parseArgs(argv) {
  const options = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag === '--stdio') {
      options.stdio = true;
    } else if (['--kid', '--origin', '--write'].includes(flag) && argv[i + 1] != null) {
      options[flag.slice(2)] = argv[++i];
    } else {
      throw new Error(USAGE);
    }
  }
  if (options.write && options.stdio) {
    throw new Error(`--write and --stdio cannot be used together.\n${USAGE}`);
  }
  return options;
}

export function defaultKid({ origin, now = new Date() }) {
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const stamp = `${now.getUTCFullYear()}-${month}`;
  if (origin) {
    return `${new URL(origin).hostname}-${stamp}`;
  }
  return `dev-${stamp}`;
}

export function generateKey(kid) {
  const { privateKey } = generateKeyPairSync('ed25519');
  const { kty, crv, x, d } = privateKey.export({ format: 'jwk' });
  return { kid, kty, crv, x, d, alg: 'EdDSA', use: 'sig' };
}

function addKey(config, key) {
  const api = (config.api ??= {});
  const signingKeys = (api.signingKeys ??= { keys: [] });
  signingKeys.keys ??= [];
  if (signingKeys.keys.some((existing) => existing.kid === key.kid)) {
    throw new Error(`Key "${key.kid}" already exists in api.signingKeys.keys`);
  }
  signingKeys.keys.push(key);
  if (!signingKeys.current) {
    signingKeys.current = key.kid;
  }
  return config;
}

const CLIPBOARD_TOOLS = {
  darwin: [['pbcopy']],
  win32: [['clip']],
  linux: [['wl-copy'], ['xclip', '-selection', 'clipboard'], ['xsel', '--clipboard', '--input']],
};

export function copyToClipboard(text, platform = process.platform) {
  const tools = CLIPBOARD_TOOLS[platform] ?? CLIPBOARD_TOOLS.linux;
  for (const [command, ...args] of tools) {
    const result = spawnSync(command, args, { input: text, stdio: ['pipe', 'ignore', 'ignore'] });
    if (!result.error && result.status === 0) {
      return;
    }
  }
  throw new Error('No clipboard tool found. Run again with --stdio to print the block instead.');
}

export async function runKeygen({ kid, origin, write, stdio, copy = copyToClipboard }) {
  if (write && stdio) {
    throw new Error(`--write and --stdio cannot be used together.\n${USAGE}`);
  }
  const key = generateKey(kid ?? defaultKid({ origin }));
  if (!write) {
    const block = yaml.dump({ api: { signingKeys: { current: key.kid, keys: [key] } } });
    if (stdio) {
      return block;
    }
    copy(block);
    console.error(
      `Copied an api.signingKeys block (key "${key.kid}") to the clipboard. It holds a private key: paste it into a secrets file only.`,
    );
    return '';
  }
  const exists = existsSync(write);
  const text = exists ? readFileSync(write, 'utf8') : '';
  const updated = addKey(yaml.load(text) ?? {}, key);
  writeFileSync(write, yaml.dump(updated), exists ? undefined : { mode: 0o600 });
  if (/^\s*#|\s#/m.test(text)) {
    console.error(`Comments in ${write} were not kept.`);
  }
  return `Added key "${key.kid}" to ${write}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const output = await runKeygen(parseArgs(process.argv.slice(2)));
    process.stdout.write(output);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
