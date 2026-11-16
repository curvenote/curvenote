import { z } from 'zod';
import type { AffiliationFields, AuthorFields, FundingFields } from '@curvenote/check-definitions';
import { coerceToList } from '../utils/coerceToList.js';
import { parseEach } from '../utils/parseEach.js';
import { readWorkAuthors } from './workAuthors.js';

export type WorkFields = {
  title: string;
  authors: AuthorFields[];
  affiliations: AffiliationFields[];
  abstract?: string;
  funding: FundingFields[];
  license?: string;
  competingInterests?: string;
};

export type WorkVersionFields = {
  title: string | null;
  authors: string[];
  author_details: unknown;
  metadata: unknown;
};

const optionalString = z.string().optional().catch(undefined);

const affiliationSchema = z.object({
  id: optionalString,
  name: optionalString,
});

const fundingSchema = z.object({
  statement: optionalString,
  awards: z.array(z.unknown()).optional().catch(undefined),
});

const licenseSchema = z.object({ id: optionalString, name: optionalString, url: optionalString });

const partSchema = z.union([z.string(), z.array(z.string()).transform((p) => p.join('\n\n'))]);

const mystSchema = z.object({
  title: optionalString,
  authors: z.unknown().optional(),
  affiliations: z.unknown().optional(),
  abstract: partSchema.optional().catch(undefined),
  parts: z
    .object({
      abstract: partSchema.optional().catch(undefined),
      competing_interests: partSchema.optional().catch(undefined),
    })
    .catch({}),
  funding: z.unknown().optional(),
  license: z.unknown().optional(),
});

function readLicense(license: unknown): string | undefined {
  const content = z.object({ content: z.unknown().optional() }).safeParse(license);
  const value = (content.success ? content.data.content : undefined) ?? license;
  if (typeof value === 'string') {
    return value;
  }
  const parsed = licenseSchema.safeParse(value);
  return parsed.success ? (parsed.data.id ?? parsed.data.name ?? parsed.data.url) : undefined;
}

const emptyMyst = mystSchema.parse({});

const metadataSchema = z.object({ 'frontmatter.myst': mystSchema.catch(emptyMyst) });

function readMyst(metadata: unknown): z.infer<typeof mystSchema> {
  const parsed = metadataSchema.safeParse(metadata);
  return parsed.success ? parsed.data['frontmatter.myst'] : emptyMyst;
}

function readTitle(column: string | null, mystTitle: string | undefined): string {
  if (column?.trim()) {
    return column;
  }
  return mystTitle ?? '';
}

export function workAuthorRecords(version: WorkVersionFields, mystAuthors: unknown): unknown {
  if (readWorkAuthors(version.author_details, []).length > 0) {
    return version.author_details;
  }
  return mystAuthors;
}

function readAuthors(version: WorkVersionFields, mystAuthors: unknown): AuthorFields[] {
  return readWorkAuthors(workAuthorRecords(version, mystAuthors), version.authors);
}

export function readWorkFields(version: WorkVersionFields): WorkFields {
  const myst = readMyst(version.metadata);
  return {
    title: readTitle(version.title, myst.title),
    authors: readAuthors(version, myst.authors),
    affiliations: parseEach(affiliationSchema, myst.affiliations),
    abstract: myst.parts.abstract ?? myst.abstract,
    funding: parseEach(fundingSchema, coerceToList(myst.funding)),
    license: readLicense(myst.license),
    competingInterests: myst.parts.competing_interests,
  };
}
