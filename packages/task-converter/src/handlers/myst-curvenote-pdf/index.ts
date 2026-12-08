/**
 * HAT conversion handler: myst-curvenote-pdf
 *
 * MyST package → Curvenote + Typst → PDF. Downloads the version's MyST package
 * (`{cdn_key}/{sourcesPrefix}/`, as myst-curvenote-web does), points manuscript.md at one
 * typst-plain export (as docx-pd-curvenote-pdf does), runs `curvenote build manuscript.md
 * --typst`, then uploads the PDF to the version's export slot.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { normalizeExportFilename } from '../../utils.js';
import { runMystBuild } from '../docx-pandoc-myst-pdf/runMystBuild.js';
import { downloadMystPackage, MYST_MANUSCRIPT, MYST_PROJECT_CONFIG } from '../mystPackage.js';
import { uploadPdfAndUpdateWorkVersion } from '../pdfUtils.js';
import type { ConversionHandler } from '../types.js';
import { withoutProjectExports, withTypstPdfExport } from './typstExport.js';

export const runMystCurvenotePdf: ConversionHandler = async (ctx) => {
  const { payload, tmpFolder, client, res } = ctx;
  const workVersion = payload.workVersion;
  const exportFilename = normalizeExportFilename(payload.filename ?? '');
  const workDir = path.resolve(tmpFolder);

  await downloadMystPackage(ctx, workVersion, workDir);

  await client.jobs.running(res, 'Preparing the PDF export...');
  const manuscriptPath = path.join(workDir, MYST_MANUSCRIPT);
  const manuscript = await fs.readFile(manuscriptPath, 'utf-8');
  await fs.writeFile(
    manuscriptPath,
    withTypstPdfExport(manuscript, `exports/${exportFilename}`),
    'utf-8',
  );
  const configPath = path.join(workDir, MYST_PROJECT_CONFIG);
  const config = await fs.readFile(configPath, 'utf-8');
  await fs.writeFile(configPath, withoutProjectExports(config), 'utf-8');

  await client.jobs.running(res, 'Building PDF with Curvenote...');
  const pdfPath = await runMystBuild(workDir, exportFilename, MYST_MANUSCRIPT);

  await client.jobs.running(res, 'Uploading PDF and updating work version...');
  return uploadPdfAndUpdateWorkVersion(client, workVersion, pdfPath, exportFilename);
};
