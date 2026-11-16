import { credit } from 'credit-roles';
import type { CheckInterface } from '../types.js';
import {
  getCheckDefinition,
  validateAuthorsExist,
  validateAuthorsHaveAffiliations,
  validateCorrespondingAuthor,
  validateCorrespondingAuthorPhone,
} from '@curvenote/check-definitions';
import { pass, fail, error, withFile } from '../utils.js';
import { getFrontmatter } from './utils.js';

export const authorsDefined: CheckInterface = {
  ...getCheckDefinition('authors-exist'),
  validate: async (session) => {
    const { file, config } = await getFrontmatter(session, 'authors');
    return withFile(validateAuthorsExist(config?.authors ?? []), file);
  },
};

export const correspondingAuthor: CheckInterface = {
  ...getCheckDefinition('authors-corresponding'),
  validate: async (session) => {
    const { file, config } = await getFrontmatter(session, 'authors');
    return withFile(validateCorrespondingAuthor(config?.authors ?? []), file);
  },
};

export const correspondingAuthorPhone: CheckInterface = {
  ...getCheckDefinition('authors-corresponding-phone'),
  validate: async (session) => {
    const { file, config } = await getFrontmatter(session, 'authors');
    return withFile(validateCorrespondingAuthorPhone(config?.authors ?? []), file);
  },
};

export const authorsHaveAffiliations: CheckInterface = {
  ...getCheckDefinition('authors-have-affiliations'),
  validate: async (session) => {
    const { file, config } = await getFrontmatter(session, 'authors');
    return withFile(validateAuthorsHaveAffiliations(config?.authors ?? []), file);
  },
};

export const authorsHaveOrcid: CheckInterface = {
  ...getCheckDefinition('authors-have-orcid'),
  validate: async (session) => {
    const { file, config } = await getFrontmatter(session, 'authors');
    const authors = config?.authors ?? [];
    const help = 'Add an ORCID to each author';
    if (authors.length === 0) {
      return error('No authors found', { file, cause: authorsDefined.id, help });
    }
    return authors.map(({ name, orcid }) =>
      orcid
        ? pass(`${name} has an ORCID`, {
            file,
            nice: 'Thanks for adding ORCIDs, robots love orchids 🤖💚🌸',
          })
        : fail(`${name} does not have an ORCID`, { file, help }),
    );
  },
};

export const authorsHaveCreditRoles: CheckInterface = {
  ...getCheckDefinition('authors-have-credit-roles'),
  validate: async (session) => {
    const { file, config } = await getFrontmatter(session, 'authors');
    const authors = config?.authors ?? [];
    const help = 'Add CRediT roles to each author';
    if (authors.length === 0) {
      return error('No authors found', { file, cause: authorsDefined.id, help });
    }
    return authors
      .map(({ name, roles }) => {
        if (!roles || roles.length === 0) {
          return fail(`${name} does not have any CRediT Roles`, {
            file,
            help,
          });
        }
        return roles.map((role) =>
          credit.validate(role)
            ? pass(`${name} has valid CRediT role of "${role}"`, {
                file,
                nice: 'All CRediT roles look good 🥳',
              })
            : fail(`${name} has an invalid CRediT role of "${role}"`, {
                file,
                help: `Change the role "${role}" to a valid CRediT role`,
              }),
        );
      })
      .flat();
  },
};

export const authorRules = [
  authorsDefined,
  correspondingAuthor,
  correspondingAuthorPhone,
  authorsHaveAffiliations,
  authorsHaveOrcid,
  authorsHaveCreditRoles,
];
