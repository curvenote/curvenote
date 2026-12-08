/**
 * Download a work version's MyST package (`{cdn_key}/{sourcesPrefix}/`, default `sources/myst`)
 * into the work dir: manuscript.md, myst.yml, references.bib, media/. Shared by the MyST web and
 * PDF builds.
 *
 * Expects SCMS to have already filtered `metadata.files` to the package prefix; this re-validates
 * paths and rejects anything outside the package.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import {
  isSafeMystWebPackageRelativePath,
  mystWebPackageRelativePath,
  resolveMystWebSourcesPrefix,
} from '@curvenote/common';
import type { FileMetadataSectionItem, WorkVersionPayload } from '../payload.js';
import { downloadFile } from '../utils.js';
import type { ConversionHandlerContext } from './types.js';

export const MYST_MANUSCRIPT = 'manuscript.md';
export const MYST_PROJECT_CONFIG = 'myst.yml';

export function listPackageFiles(
  metadata: { files?: Record<string, unknown> } | null,
  sourcesPrefix: string,
  cdnKey: string,
): Array<{ file: FileMetadataSectionItem & { pathKey: string }; rel: string }> {
  const fromFiles = metadata?.files ?? {};
  const out: Array<{ file: FileMetadataSectionItem & { pathKey: string }; rel: string }> = [];
  for (const [pathKey, entry] of Object.entries(fromFiles)) {
    if (!entry || typeof entry !== 'object') continue;
    const file = { ...(entry as FileMetadataSectionItem), pathKey };
    const full = (file.path || pathKey || '').replace(/^\/+/, '');
    const rel = mystWebPackageRelativePath(full, sourcesPrefix, cdnKey);
    if (!rel || !isSafeMystWebPackageRelativePath(rel)) continue;
    out.push({ file, rel });
  }
  return out;
}

/**
 * Download the package into `workDir`, after checking it has a manuscript.md and a myst.yml.
 * Throws with the reason when either is missing, or a file has no signed URL.
 */
export async function downloadMystPackage(
  ctx: Pick<ConversionHandlerContext, 'client' | 'res'>,
  workVersion: WorkVersionPayload,
  workDir: string,
): Promise<void> {
  const { client, res } = ctx;
  if (!workVersion.cdn_key?.trim()) {
    throw new Error('Work version is missing cdn_key; cannot find its MyST package');
  }
  const sourcesPrefix = resolveMystWebSourcesPrefix(workVersion.metadata);
  const packageFiles = listPackageFiles(workVersion.metadata, sourcesPrefix, workVersion.cdn_key);

  if (!packageFiles.some((p) => p.rel === MYST_MANUSCRIPT)) {
    throw new Error(`No ${MYST_MANUSCRIPT} under ${sourcesPrefix}`);
  }
  if (!packageFiles.some((p) => p.rel === MYST_PROJECT_CONFIG)) {
    throw new Error(
      `No ${MYST_PROJECT_CONFIG} under ${sourcesPrefix}; Foundry must emit project frontmatter`,
    );
  }

  await client.jobs.running(res, `Downloading MyST package from ${sourcesPrefix}...`);
  for (const { file, rel } of packageFiles) {
    if (!file.signedUrl) {
      throw new Error(`Missing signedUrl for ${rel}`);
    }
    const dest = path.resolve(workDir, rel);
    if (!dest.startsWith(workDir + path.sep) && dest !== workDir) {
      throw new Error(`Refusing to write outside work dir: ${rel}`);
    }
    const destDir = path.dirname(dest);
    await fs.mkdir(destDir, { recursive: true });
    await downloadFile(file, destDir, path.basename(rel));
  }
}
