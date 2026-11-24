#!/usr/bin/env node

/**
 * Stops an SCMS build whose app config has a problem with its signing secrets:
 * two secrets that hold the same value (trailing NUL bytes aside), a secret that holds a control
 * character, and, outside the test, ci-test and development config environments, a secret
 * shorter than 32 characters or one copied from the sample or test config. Prints the problems
 * by key name, never a value, and exits 1 if there are any.
 *
 * It loads the config the way the build does (platform/scms/vite.config.mts): from the
 * APP_CONFIG environment variable when it is set (Vercel), otherwise from the .app-config files
 * in the app directory, validated against .app-config.schema.yml. The config
 * environment is VITE_APP_CONFIG_ENV when set, otherwise what @app-config reads (APP_CONFIG_ENV,
 * then NODE_ENV, then ENV); none at all gets every check.
 *
 * The checks themselves are `findSecretProblems` in ./lib/config-secrets.mjs, the one copy of the
 * rules, which @curvenote/scms-server re-exports and the server also runs once at start. It
 * imports nothing, so this script needs no package build.
 *
 * Usage (from platform/scms, as `bun run check:config-secrets` and `build:prod` do):
 *   node ../../scripts/check-config-secrets.mjs [--dir <config directory>]
 *
 * With `--config-json <file>` it checks a config @app-config has already merged, such as an
 * APP_CONFIG.json a deploy writes, before the config is pushed. The config environment is then
 * `--environment` (the NODE_ENV the config was merged for); without it, every check applies. That
 * path loads nothing else, so it runs where the workspace is not installed:
 *   node scripts/check-config-secrets.mjs --config-json <file> [--environment <env>]
 */

import { readFileSync } from 'fs';
import { createRequire } from 'module';
import { dirname, join, resolve } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import {
  describeSecretProblem,
  findSecretProblems,
  listSigningSecretKeys,
} from './lib/config-secrets.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// From scripts/, up to the curvenote root
const CURVENOTE_ROOT = join(__dirname, '..');
const SCMS_SERVER_DIR = join(CURVENOTE_ROOT, 'packages', 'scms-server');

const NAME = 'check-config-secrets';

/** The value after `flag`, or undefined when the flag is absent; exits 2 when it has none. */
function flagValue(argv, flag, what) {
  const index = argv.indexOf(flag);
  if (index < 0) return undefined;
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) {
    console.error(`${NAME}: ${flag} needs ${what}`);
    process.exit(2);
  }
  return value;
}

function parseArgs(argv) {
  const dir = flagValue(argv, '--dir', 'a directory');
  const configJson = flagValue(argv, '--config-json', 'a file');
  const environment = flagValue(argv, '--environment', 'an environment name');
  if (dir && configJson) {
    console.error(`${NAME}: pass --dir or --config-json, not both`);
    process.exit(2);
  }
  return {
    configDir: resolve(process.cwd(), dir ?? '.'),
    configJson: configJson ? resolve(process.cwd(), configJson) : undefined,
    environment,
  };
}

/** First line only: a YAML parse error's later lines quote the file, which can hold a secret. */
function firstLine(message) {
  return String(message ?? '')
    .split('\n')[0]
    .slice(0, 300);
}

/** The config and environment from a merged config file. Never prints the file's contents. */
function loadConfigJson(file, environment) {
  try {
    return { fullConfig: JSON.parse(readFileSync(file, 'utf8')), environment };
  } catch (error) {
    // Not the message: a JSON parse error quotes the text around the error, which can be a secret
    console.error(`${NAME}: could not read the app config JSON from ${file}`);
    console.error(`  ${error?.code ?? error?.name ?? 'Error'}`);
    process.exit(1);
  }
}

/** The config the build will use, loaded and validated the way the build loads it. */
async function loadConfigDir(configDir) {
  // The same @app-config the app resolves
  const requireFromServer = createRequire(join(SCMS_SERVER_DIR, 'package.json'));
  const { loadValidatedConfig } = await import(
    pathToFileURL(requireFromServer.resolve('@app-config/config')).href
  );
  try {
    return await loadValidatedConfig(
      {
        environmentOverride: process.env.VITE_APP_CONFIG_ENV || undefined,
        directory: configDir,
      },
      { directory: CURVENOTE_ROOT },
    );
  } catch (error) {
    console.error(`${NAME}: could not load the app config from ${configDir}`);
    console.error(`  ${error?.name ?? 'Error'}: ${firstLine(error?.message)}`);
    process.exit(1);
  }
}

async function main() {
  const { configDir, configJson, environment } = parseArgs(process.argv.slice(2));
  const loaded = configJson
    ? loadConfigJson(configJson, environment)
    : await loadConfigDir(configDir);

  const label = `environment: ${loaded.environment ?? 'not set'}`;
  const problems = findSecretProblems(loaded.fullConfig, loaded.environment);
  const checked = listSigningSecretKeys(loaded.fullConfig).length;

  if (problems.length === 0) {
    console.log(`${NAME}: ${checked} signing secrets checked, no problems (${label})`);
    return;
  }

  console.error(
    `${NAME}: ${problems.length} problem${problems.length === 1 ? '' : 's'} with the app config's signing secrets (${label}):`,
  );
  for (const problem of problems) console.error(`  - ${describeSecretProblem(problem)}`);
  console.error(
    'Give each signing secret its own random value of at least 32 characters (e.g. `openssl rand -base64 48`), then deploy again.',
  );
  process.exit(1);
}

main().catch((error) => {
  console.error(`${NAME}: ${error?.name ?? 'Error'}: ${firstLine(error?.message)}`);
  process.exit(1);
});
