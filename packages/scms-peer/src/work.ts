import { z } from 'zod';
import { parseWith, type Parsed } from './parsed.js';

export type PeerWorkFields = {
  title: string;
  description: string | null;
  authors: string[];
  author_details: unknown[];
  date: string | null;
};

const workSchema = z.object(
  {
    title: z.string({ error: 'work.title is required' }).min(1, 'work.title is required'),
    description: z
      .string()
      .nullish()
      .transform((value) => value ?? null),
    authors: z.array(z.string(), { error: 'work.authors must be a list of names' }).default([]),
    author_details: z
      .array(z.unknown(), { error: 'work.author_details must be a list' })
      .default([]),
    date: z
      .string()
      .nullish()
      .transform((value) => value ?? null),
  },
  { error: 'work must be an object' },
);

export function parseWorkFields(metadata: Record<string, unknown>): Parsed<PeerWorkFields> {
  return parseWith(workSchema, metadata.work ?? {});
}
