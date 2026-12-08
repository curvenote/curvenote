import { isDeepStrictEqual } from 'node:util';
import { formatDate } from '@curvenote/common';
import type { Prisma } from '@curvenote/scms-db';
import type { WorkVersionFields } from '@curvenote/scms-core/server';
import { dbWriteVersionFields } from './workFields.server.js';

const MYST_KEY = 'frontmatter.myst';

type Metadata = Record<string, unknown>;

function metadataOf(version: WorkVersionFields): Metadata {
  const { metadata } = version;
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return {};
  }
  return metadata as Metadata;
}

function withMystOf(from: WorkVersionFields, onto: WorkVersionFields): Metadata {
  const kept = Object.entries(metadataOf(onto)).filter(([key]) => key !== MYST_KEY);
  const myst = metadataOf(from)[MYST_KEY];
  if (myst === undefined) {
    return Object.fromEntries(kept);
  }
  return Object.fromEntries([...kept, [MYST_KEY, myst]]);
}

function carriedFields(from: WorkVersionFields, onto: WorkVersionFields): WorkVersionFields {
  return {
    title: from.title,
    authors: from.authors,
    author_details: from.author_details,
    metadata: withMystOf(from, onto),
  };
}

function sameFields(a: WorkVersionFields, b: WorkVersionFields): boolean {
  return (
    a.title === b.title &&
    isDeepStrictEqual(a.authors, b.authors) &&
    isDeepStrictEqual(a.author_details, b.author_details) &&
    isDeepStrictEqual(a.metadata, b.metadata)
  );
}

type CarryWorkFields = {
  from: WorkVersionFields;
  workVersionId: string;
};

export async function dbCarryWorkFields(
  tx: Prisma.TransactionClient,
  { from, workVersionId }: CarryWorkFields,
): Promise<boolean> {
  const date_modified = formatDate();
  return dbWriteVersionFields(tx, { workVersionId, date_modified }, (onto) => {
    const carried = carriedFields(from, onto);
    if (sameFields(carried, onto)) {
      return undefined;
    }
    return carried;
  });
}
