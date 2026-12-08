import { z } from 'zod';
import type { AuthorFields } from '@curvenote/check-definitions';
import { parseEach } from '../utils/parseEach.js';

const workAuthorSchema = z.object({
  name: z.string().trim().min(1),
  email: z.string().optional().catch(undefined),
  phone: z.string().optional().catch(undefined),
  corresponding: z.boolean().optional().catch(undefined),
  affiliations: z.array(z.unknown()).optional().catch(undefined),
  orcid: z.string().optional().catch(undefined),
});

export function readWorkAuthors(authorDetails: unknown, authorNames: string[]): AuthorFields[] {
  const authors = parseEach(workAuthorSchema, authorDetails);
  if (authors.length > 0) {
    return authors;
  }
  return authorNames.filter((name) => name.trim() !== '').map((name) => ({ name }));
}
