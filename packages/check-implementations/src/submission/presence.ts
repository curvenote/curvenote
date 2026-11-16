import path from 'node:path';
import { loadProjectFromDisk, resolveFrontmatterParts, selectFile } from 'myst-cli';
import { copyNode, extractPart, toText } from 'myst-common';
import {
  getCheckDefinition,
  validateCompetingInterestsExist,
  validateFundingExists,
  validateLicenseExists,
  validateTitleExists,
} from '@curvenote/check-definitions';
import type { CheckInterface } from '../types.js';
import { error, withFile } from '../utils.js';
import { getFrontmatter } from './utils.js';

export const titleExists: CheckInterface = {
  ...getCheckDefinition('title-exists'),
  validate: async (session) => {
    const { file, config } = await getFrontmatter(session, 'title');
    return withFile(validateTitleExists(config?.title), file);
  },
};

export const fundingExists: CheckInterface = {
  ...getCheckDefinition('funding-exists'),
  validate: async (session) => {
    const { file, config } = await getFrontmatter(session, 'funding');
    return withFile(validateFundingExists(config?.funding ?? []), file);
  },
};

export const licenseExists: CheckInterface = {
  ...getCheckDefinition('license-exists'),
  validate: async (session) => {
    const { file, config } = await getFrontmatter(session, 'license');
    const content = config?.license?.content;
    return withFile(validateLicenseExists(content?.id ?? content?.name ?? content?.url), file);
  },
};

export const competingInterestsExist: CheckInterface = {
  ...getCheckDefinition('competing-interests-exist'),
  validate: async (session) => {
    const { file } = await loadProjectFromDisk(session);
    const { mdast, frontmatter } = selectFile(session, path.resolve(file)) ?? {};
    if (!mdast) return error('Error loading content', { file });
    const part = extractPart(copyNode(mdast), 'competing_interests', {
      frontmatterParts: resolveFrontmatterParts(session, frontmatter),
    });
    const statement = part ? toText(part) : undefined;
    return withFile(validateCompetingInterestsExist(statement), file);
  },
};

export const presenceRules = [titleExists, fundingExists, licenseExists, competingInterestsExist];
