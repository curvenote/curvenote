import { z } from 'zod';
import {
  AUTHOR_METADATA_FIELD,
  type AuthorFieldMetadata,
} from '../components/authors/mystAuthorAdapters.js';
import type { ChecksChoices } from './schema.js';
import type { FundingAward, WorkFieldsChange } from './workFieldsWriter.js';

export const CHECKS_FIELD = {
  title: 'check:title',
  abstract: 'check:abstract',
  phone: 'check:phone',
  funder: 'check:funder',
  award: 'check:award',
  noFunding: 'check:no-funding',
  license: 'check:license',
  competingInterests: 'check:competing-interests',
  noCompetingInterests: 'check:no-competing-interests',
} as const;

const optionalString = z.string().optional();

const authorMetadataSchema = z.object({
  authors: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      email: optionalString,
      corresponding: z.boolean().optional(),
      orcid: optionalString,
      affiliationIds: z.array(z.string()),
    }),
  ),
  affiliations: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      ror: optionalString,
      rorFields: z.array(z.string()).optional(),
      department: optionalString,
      address: optionalString,
      city: optionalString,
      country: optionalString,
      email: optionalString,
    }),
  ),
});

function postedText(form: FormData, name: string): string | undefined {
  const value = form.get(name);
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function statementOf(form: FormData, text: string, none: { box: string; statement?: string }) {
  return form.has(none.box) ? none.statement : postedText(form, text);
}

function noFundingStatement(choices: ChecksChoices, form: FormData): string | undefined {
  if (form.has(CHECKS_FIELD.noFunding)) {
    return choices.noFunding;
  }
  return undefined;
}

function listedLicense(choices: ChecksChoices, form: FormData): string | undefined {
  const posted = postedText(form, CHECKS_FIELD.license);
  return choices.licenses?.find((choice) => choice.id === posted)?.id;
}

function textValue(value: FormDataEntryValue | undefined): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  return value.trim() || undefined;
}

type PostedAward = { funder?: string; award?: string };

function postedAwardRows(form: FormData): PostedAward[] {
  if (form.has(CHECKS_FIELD.noFunding)) {
    return [];
  }
  const awards = form.getAll(CHECKS_FIELD.award);
  return form.getAll(CHECKS_FIELD.funder).map((funder, at) => ({
    funder: textValue(funder),
    award: textValue(awards[at]),
  }));
}

function postedAwards(form: FormData): FundingAward[] | undefined {
  const awards = postedAwardRows(form).flatMap(({ funder, award }) => {
    if (!funder) {
      return [];
    }
    return [award ? { funder, award } : { funder }];
  });
  if (awards.length === 0) {
    return undefined;
  }
  return awards;
}

export function missingFunderError(form: FormData): string | undefined {
  const orphan = postedAwardRows(form).find(({ funder, award }) => award && !funder);
  if (!orphan) {
    return undefined;
  }
  return `Add the funder of award ${orphan.award}`;
}

export function postedAuthorMetadata(form: FormData): AuthorFieldMetadata | undefined {
  const raw = form.get(AUTHOR_METADATA_FIELD);
  if (typeof raw !== 'string') {
    return undefined;
  }
  try {
    const parsed = authorMetadataSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

export function postedWorkFields(choices: ChecksChoices, form: FormData): WorkFieldsChange {
  const change: WorkFieldsChange = {
    title: postedText(form, CHECKS_FIELD.title),
    abstract: postedText(form, CHECKS_FIELD.abstract),
    phone: postedText(form, CHECKS_FIELD.phone),
    funding: noFundingStatement(choices, form),
    awards: postedAwards(form),
    license: listedLicense(choices, form),
    competingInterests: statementOf(form, CHECKS_FIELD.competingInterests, {
      box: CHECKS_FIELD.noCompetingInterests,
      statement: choices.noCompetingInterests,
    }),
    authorMetadata: postedAuthorMetadata(form),
  };
  return Object.fromEntries(Object.entries(change).filter(([, value]) => value !== undefined));
}
