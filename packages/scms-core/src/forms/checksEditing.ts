import { correspondingAuthor } from '@curvenote/check-definitions';
import {
  mystFrontmatterToAuthorField,
  type AuthorFieldMetadata,
} from '../components/authors/mystAuthorAdapters.js';
import type { ChecksChoices } from './schema.js';
import { readWorkFields, workAuthorRecords, type WorkVersionFields } from './workFields.js';
import { mystRecordOf } from './workFieldsWriter.js';

export type ChecksEditing = {
  authorMetadata: AuthorFieldMetadata;
  contactName?: string;
  choices?: ChecksChoices;
};

export function checksEditing(version: WorkVersionFields): ChecksEditing {
  const myst = mystRecordOf(version);
  const authors = workAuthorRecords(version, myst.authors);
  const work = readWorkFields(version);
  return {
    authorMetadata: mystFrontmatterToAuthorField({ ...myst, authors }, version.authors),
    contactName: correspondingAuthor(work.authors)?.name,
  };
}

export function checksChoices(step: ChecksChoices): ChecksChoices {
  const { licenses, noFunding, noCompetingInterests } = step;
  return { licenses, noFunding, noCompetingInterests };
}
