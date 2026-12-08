/**
 * HAT conversion handler: myst-curvenote-web
 *
 * Pull `{cdn_key}/{sourcesPrefix}/` (default `sources/myst`) — manuscript.md,
 * myst.yml, references.bib, media/ — run `curvenote build`, upload `_build/site`
 * to the CDN key root (docx-style), merge `myst` into contains.
 *
 * Expects SCMS to have already filtered `metadata.files` to the package prefix;
 * this handler re-validates paths and rejects anything outside the package.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { WorkContents } from '@curvenote/scms-core';
import type { ConversionHandler } from '../types.js';
import { downloadMystPackage } from '../mystPackage.js';
import { runSiteBuild } from '../docx-pandoc-myst-web/runSiteBuild.js';
import { copyProjectSourcesIntoSite } from '../docx-pandoc-myst-web/copyProjectSourcesIntoSite.js';

export const runMystCurvenoteWeb: ConversionHandler = async (ctx) => {
  const { payload, tmpFolder, client, res } = ctx;
  const workVersion = payload.workVersion;
  const workDir = path.resolve(tmpFolder);

  if (!workVersion.cdn?.trim() || !workVersion.cdn_key?.trim()) {
    throw new Error('Work version is missing cdn/cdn_key; cannot upload web article to storage');
  }

  await downloadMystPackage(ctx, workVersion, workDir);

  await client.jobs.running(res, 'Building web article...');
  const sitePath = await runSiteBuild(workDir);

  await client.jobs.running(res, 'Bundling source materials into site...');
  await copyProjectSourcesIntoSite(workDir, sitePath);

  try {
    await fs.access(path.join(sitePath, 'config.json'));
  } catch {
    throw new Error('Site build did not produce _build/site/config.json');
  }

  await client.jobs.running(res, 'Uploading web article to CDN...');
  const uploadResult = await client.uploads.uploadFolderToCdn({
    cdn: workVersion.cdn,
    cdnKey: workVersion.cdn_key,
    localFolder: sitePath,
  });

  await client.jobs.running(res, 'Updating work contains...');
  await client.works.mergeContainsIntoWorkAndVersion(workVersion.work_id, workVersion.id, [
    WorkContents.MYST,
  ]);

  return `${uploadResult.cdnKey}/config.json`;
};
