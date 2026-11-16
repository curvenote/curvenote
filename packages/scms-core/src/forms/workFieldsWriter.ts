import { z } from 'zod';
import {
  authorFieldToMystFrontmatter,
  deriveWorkVersionAuthors,
  type AuthorFieldMetadata,
} from '../components/authors/mystAuthorAdapters.js';
import { coerceToList } from '../utils/coerceToList.js';
import { readWorkAuthors } from './workAuthors.js';
import { workAuthorRecords, type WorkVersionFields } from './workFields.js';

type MystRecord = Record<string, unknown>;

export type FundingAward = { funder: string; award?: string };

export type WorkFieldsChange = {
  title?: string;
  abstract?: string;
  funding?: string;
  awards?: FundingAward[];
  license?: string;
  competingInterests?: string;
  phone?: string;
  authorMetadata?: AuthorFieldMetadata;
};

export type WorkContact = { authorIndex?: number };

const anyRecord = z.record(z.string(), z.unknown()).catch({});

export function mystRecordOf(version: WorkVersionFields): MystRecord {
  return anyRecord.parse(anyRecord.parse(version.metadata)['frontmatter.myst']);
}

function textOf(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function mystAward({ funder, award }: FundingAward): MystRecord {
  return { ...(award && { id: award }), sources: [{ name: funder }] };
}

function withFunding(funding: unknown, change: WorkFieldsChange): unknown[] | undefined {
  const statement = textOf(change.funding);
  const awards = change.awards?.map(mystAward);
  if (!statement && !awards) {
    return undefined;
  }
  const [first, ...rest] = coerceToList(funding);
  return [
    { ...anyRecord.parse(first), ...(statement && { statement }), ...(awards && { awards }) },
    ...rest,
  ];
}

function recordIndexOf(records: unknown[], authorIndex: number): number {
  const readable = records.flatMap((record, at) =>
    readWorkAuthors([record], []).length > 0 ? [at] : [],
  );
  return readable[authorIndex] ?? -1;
}

type PhoneEdit = { phone: string; authorIndex: number };

function phoneEdit(change: WorkFieldsChange, contact: WorkContact): PhoneEdit | undefined {
  const phone = textOf(change.phone);
  if (!phone || contact.authorIndex === undefined) {
    return undefined;
  }
  return { phone, authorIndex: contact.authorIndex };
}

function withPhone(authors: unknown, { phone, authorIndex }: PhoneEdit): unknown[] {
  const list = coerceToList(authors);
  const index = recordIndexOf(list, authorIndex);
  return list.map((author, at) => {
    if (at !== index) {
      return author;
    }
    return { ...anyRecord.parse(author), phone };
  });
}

function withParts(myst: MystRecord, change: WorkFieldsChange): MystRecord | undefined {
  const abstract = textOf(change.abstract);
  const competingInterests = textOf(change.competingInterests);
  if (!abstract && !competingInterests) {
    return undefined;
  }
  return {
    ...anyRecord.parse(myst.parts),
    ...(abstract && { abstract: [abstract] }),
    ...(competingInterests && { competing_interests: [competingInterests] }),
  };
}

function mystUpdates(myst: MystRecord, change: WorkFieldsChange): MystRecord {
  const title = textOf(change.title);
  const parts = withParts(myst, change);
  const funding = withFunding(myst.funding, change);
  const license = textOf(change.license);
  return {
    ...(title && { title }),
    ...(parts && { parts }),
    ...(funding && { funding }),
    ...(license && { license }),
  };
}

function editedAuthors(
  version: WorkVersionFields,
  change: WorkFieldsChange,
  contact: WorkContact,
): MystRecord | undefined {
  const phone = phoneEdit(change, contact);
  if (!change.authorMetadata && !phone) {
    return undefined;
  }
  const myst = mystRecordOf(version);
  const authors = coerceToList(workAuthorRecords(version, myst.authors));
  const edited = change.authorMetadata
    ? authorFieldToMystFrontmatter(change.authorMetadata, { ...myst, authors })
    : { ...myst, authors };
  if (!phone) {
    return edited;
  }
  return { ...edited, authors: withPhone(edited.authors, phone) };
}

export function writeWorkFields(
  version: WorkVersionFields,
  change: WorkFieldsChange,
  contact: WorkContact = {},
): WorkVersionFields {
  const edited = editedAuthors(version, change, contact);
  const myst = edited ?? mystRecordOf(version);
  const updates = mystUpdates(myst, change);
  if (!edited && Object.keys(updates).length === 0) {
    return version;
  }
  const next = { ...myst, ...updates };
  const authors = coerceToList(next.authors);
  return {
    title: textOf(change.title) ?? version.title,
    authors: edited
      ? deriveWorkVersionAuthors(authors.map((author) => anyRecord.parse(author)))
      : version.authors,
    author_details: edited ? authors : version.author_details,
    metadata: { ...anyRecord.parse(version.metadata), 'frontmatter.myst': next },
  };
}
