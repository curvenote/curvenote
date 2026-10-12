import fs from 'node:fs';
import { dump, load } from 'js-yaml';
import { configFromPath, defaultConfigFile, writeConfigs } from 'myst-cli';
import { writeFileToFolder } from 'myst-cli-utils';
import type { ISession } from '../session/types.js';
import { DEFAULT_SITE_TEMPLATE_URL, resolveSiteTemplate } from '../utils/siteTemplate.js';

function readSiteTemplate(file: string): unknown {
  if (!fs.existsSync(file)) return undefined;
  return (load(fs.readFileSync(file, 'utf-8')) as Record<string, any> | null)?.site?.template;
}

/**
 * `writeConfigs` from myst-cli, but `site.template` is written as the user wrote it.
 *
 * The session store holds the resolved template (`curvenote@latest` is stored as its zip URL, and
 * a missing template as the default), and `writeConfigs` saves what the store holds. When that is
 * the only difference, the value from the file, or from the `siteConfig` passed in, is put back,
 * and a template that was not there is not added.
 */
export async function writeConfigsKeepingTemplate(
  session: ISession,
  path: string,
  newConfigs?: { siteConfig?: Record<string, any>; projectConfig?: Record<string, any> },
) {
  const file = configFromPath(session, path) || defaultConfigFile(session, path);
  const before = readSiteTemplate(file);
  const wanted = newConfigs?.siteConfig?.template ?? before;
  await writeConfigs(session, path, newConfigs);
  if (!fs.existsSync(file)) return;
  const raw = load(fs.readFileSync(file, 'utf-8')) as Record<string, any> | null;
  const written = raw?.site?.template;
  if (!raw || !written || written === wanted) return;
  if (wanted === undefined) {
    // Nothing was asked for, so the default that was only filled in is dropped again
    if (written !== DEFAULT_SITE_TEMPLATE_URL) return;
    delete raw.site.template;
  } else {
    if (
      typeof wanted !== 'string' ||
      resolveSiteTemplate(wanted, { cwd: path }).template !== written
    ) {
      return;
    }
    raw.site.template = wanted;
  }
  writeFileToFolder(file, dump(raw), 'utf-8');
}
