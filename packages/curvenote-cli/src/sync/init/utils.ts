import fs from 'node:fs';
import { basename } from 'node:path';
import { configFromPath, defaultConfigFile } from 'myst-cli';
import { writeFileToFolder } from 'myst-cli-utils';
import type { ProjectConfig } from 'myst-config';
import yaml from 'js-yaml';
import type { ISession } from '../../session/types.js';
import {
  DEFAULT_SITE_TEMPLATE_NAME,
  rejectedTemplateMessage,
  resolveSiteTemplate,
} from '../../utils/siteTemplate.js';
import { cleanProjectConfigForWrite } from '../utils.js';

/**
 * Write project config to YAML file without data expansion.
 * Safely updates only the 'project' key while preserving all other top-level keys.
 * Reads the file directly without relying on session state.
 *
 * @param session - The session object (only used for config file path resolution)
 * @param path - The path to the project directory
 * @param projectConfig - The cleaned project config to write
 */
export async function writeProjectToTemplateYmlFile(
  session: ISession,
  path: string,
  projectConfig: ProjectConfig,
): Promise<void> {
  const file = configFromPath(session, path) || defaultConfigFile(session, path);

  // Load raw YAML directly from file (no session state dependency)
  let rawConfig: Record<string, any>;
  if (fs.existsSync(file)) {
    rawConfig = yaml.load(fs.readFileSync(file, 'utf-8')) as Record<string, any>;
  } else {
    // New file - start with version
    rawConfig = { version: 1 };
  }

  // Update only the project key with cleaned config
  rawConfig.project = cleanProjectConfigForWrite(projectConfig);

  // Write using yaml.dump with safe options (no data expansion)
  const yamlContent = yaml.dump(rawConfig, {
    lineWidth: -1, // Don't wrap lines
    noRefs: true, // Don't use references
    sortKeys: false, // Keep order
  });

  writeFileToFolder(file, yamlContent, 'utf-8');
  session.log.debug(`Wrote project config to ${file}`);
}

/**
 * Make sure the config in `path` has a `site.template` that follows the template policy.
 *
 * Used after cloning a repository, whose config the CLI otherwise keeps as it is. A missing or
 * rejected template is replaced with the default (`curvenote@latest`) and the user is warned.
 * Values the policy accepts, including the `curvenote` name and GitHub repository references,
 * are left as written. Local template paths are checked from `path`, the repository folder.
 */
export function ensureCompliantSiteTemplate(session: ISession, path: string): void {
  const file = configFromPath(session, path) || defaultConfigFile(session, path);
  const rawConfig: Record<string, any> = fs.existsSync(file)
    ? ((yaml.load(fs.readFileSync(file, 'utf-8')) as Record<string, any> | null) ?? {})
    : { version: 1 };
  const site =
    rawConfig.site && typeof rawConfig.site === 'object' && !Array.isArray(rawConfig.site)
      ? rawConfig.site
      : {};
  const current = site.template;
  const resolved = resolveSiteTemplate(current, { cwd: path });
  if (resolved.status !== 'missing' && resolved.status !== 'rejected') return;
  if (resolved.status === 'rejected') {
    session.log.warn(rejectedTemplateMessage('site.template', current, resolved.reason));
  } else {
    session.log.warn(
      `No site.template in ${basename(file)}. Setting it to ${DEFAULT_SITE_TEMPLATE_NAME}.`,
    );
  }
  rawConfig.site = { ...site, template: DEFAULT_SITE_TEMPLATE_NAME };
  writeFileToFolder(
    file,
    yaml.dump(rawConfig, { lineWidth: -1, noRefs: true, sortKeys: false }),
    'utf-8',
  );
  session.log.debug(`Wrote site template to ${file}`);
}
