import inquirer from 'inquirer';
import path from 'node:path';
import { LogLevel, writeFileToFolder } from 'myst-cli-utils';
import type { VersionId } from '@curvenote/blocks';
import type { ISession } from '../session/types.js';
import {
  BlueskyTransformer,
  OxaTransformer,
  transformOxalinkStore,
} from '../transforms/links/index.js';
import { startServer } from 'myst-cli';
import { compositeLoggerFactory } from '../session/logger.js';
import CLIENT_VERSION from '../version.js';
import { encodeThemeParams, withThemeParamsInServerUrl } from './themeParams.js';

export function resolvePath(optionalPath: string | undefined, filename: string) {
  if (optionalPath) return path.join(optionalPath, filename);
  if (path.isAbsolute(filename)) return filename;
  return path.join('.', filename);
}

export function versionIdToURL(versionId: VersionId) {
  return `/blocks/${versionId.project}/${versionId.block}/versions/${versionId.version}`;
}

export async function confirmOrExit(message: string, opts?: { yes?: boolean }) {
  if (opts?.yes) return;
  const question = await inquirer.prompt([
    {
      name: 'confirm',
      message,
      type: 'confirm',
      default: false,
    },
  ]);
  if (!question.confirm) {
    process.exit();
  }
}

/** Add oxa link transformers to options */
export function addTransformersToOpts(session: ISession, opts: Record<string, any>) {
  return {
    ...opts,
    extraLinkTransformers: [
      ...(opts.extraLinkTransformers ?? []),
      new BlueskyTransformer(),
      new OxaTransformer(session),
    ],
    extraTransforms: [...(opts.extraTransforms ?? []), transformOxalinkStore as any],
  };
}

export function writeJsonLogs(session: ISession, name: string, logData: Record<string, any>) {
  writeFileToFolder(path.join(session.buildPath(), 'logs', name), JSON.stringify(logData, null, 2));
}

export async function startServerWithLoggers(session: ISession, opts: Record<string, any>) {
  // The link printed when the theme is running carries the CLI version in `?params=`
  const original = session.log;
  const logger = withThemeParamsInServerUrl(
    original,
    encodeThemeParams({ version: CLIENT_VERSION }),
  );
  session.setLogger(logger);
  let server;
  try {
    server = await startServer(session, addTransformersToOpts(session, opts));
  } finally {
    if (session.log === logger) session.setLogger(original);
  }
  if (server) {
    // Initial change here, potential for upstreaming to myst-cli
    session.server = server;
    session.setLogger(
      compositeLoggerFactory(
        { websocket: LogLevel.debug, terminal: LogLevel.info },
        process.cwd(),
        server.contentServer.sendJson,
      ),
    );
  }
}
