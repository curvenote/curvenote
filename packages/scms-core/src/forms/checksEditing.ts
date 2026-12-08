import { correspondingAuthor } from '@curvenote/check-definitions';
import {
  mystFrontmatterToAuthorField,
  type AuthorFieldMetadata,
} from '../components/authors/mystAuthorAdapters.js';
import type { ChecksChoices } from './schema.js';
import { readWorkFields, workAuthorRecords, type WorkVersionFields } from './workFields.js';
import { mystRecordOf } from './workFieldsWriter.js';

export type ChecksValues = {
  title: string;
  abstract?: string;
  competingInterests?: string;
  license?: string;
  phone?: string;
};

export type ChecksEditing = {
  authorMetadata: AuthorFieldMetadata;
  contactName?: string;
  values: ChecksValues;
  choices?: ChecksChoices;
};

export function checksEditing(version: WorkVersionFields): ChecksEditing {
  const myst = mystRecordOf(version);
  const authors = workAuthorRecords(version, myst.authors);
  const work = readWorkFields(version);
  return {
    authorMetadata: mystFrontmatterToAuthorField({ ...myst, authors }, version.authors),
    contactName: correspondingAuthor(work.authors)?.name,
    values: {
      title: work.title,
      abstract: work.abstract,
      competingInterests: work.competingInterests,
      license: work.license,
      phone: correspondingAuthor(work.authors)?.phone,
    },
  };
}

export function checksChoices(step: ChecksChoices): ChecksChoices {
  const { licenses, noFunding, noCompetingInterests } = step;
  return { licenses, noFunding, noCompetingInterests };
}
