import { uuidv7 } from 'uuidv7';
import type { DoiAuthorType } from '@curvenote/scms-core';
import { normalizeAuthorName } from '../deposit/authorTypes.js';
import type { DoiDeps } from './types.js';

type AuthorTypeAnswer = { name: string; type: DoiAuthorType };

/** Saves how the site registers each named author. Never starts or resumes a registration. */
export async function dbSaveAuthorTypes(
  prisma: DoiDeps['prisma'],
  siteId: string,
  answers: AuthorTypeAnswer[],
) {
  if (answers.length === 0) {
    return;
  }
  const now = new Date().toISOString();
  await prisma.$transaction(
    answers.map(({ name, type }) =>
      prisma.siteDoiAuthor.upsert({
        where: { site_id_name: { site_id: siteId, name } },
        create: {
          id: uuidv7(),
          date_created: now,
          date_modified: now,
          site_id: siteId,
          name,
          normalized_name: normalizeAuthorName(name),
          type,
        },
        update: { type, date_modified: now },
      }),
    ),
  );
}
