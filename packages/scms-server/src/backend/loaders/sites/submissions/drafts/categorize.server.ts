import { formatDate } from '@curvenote/common';
import {
  checkCategorizeChoice,
  type CategorizeCheck,
  type CategorizeChoice,
  type CheckedChoice,
} from '@curvenote/scms-core/server';
import { getPrismaClient } from '../../../../prisma.server.js';
import type { SiteContext } from '../../../../context.site.server.js';
import { dbUpdateDraftVersion, getOwnedFormDraft, type FormDraft } from './access.server.js';
import { dbGetCategorizeData } from './categorizeData.server.js';

export type DraftChoice = CategorizeChoice & { submissionVersionId: string };

export async function dbCheckCategorizeChoice(
  siteId: string,
  choice: CategorizeChoice,
): Promise<CheckedChoice> {
  const { collections, siteKinds } = await dbGetCategorizeData(siteId);
  return checkCategorizeChoice(collections, siteKinds, choice);
}

async function saveRevisionCategorize(draft: FormDraft): Promise<CategorizeCheck> {
  const prisma = await getPrismaClient();
  await prisma.$transaction((tx) =>
    dbUpdateDraftVersion(tx, draft, { date_modified: formatDate() }),
  );
  return { ok: true };
}

export async function saveCategorize(
  ctx: SiteContext,
  { submissionVersionId, ...choice }: DraftChoice,
): Promise<CategorizeCheck> {
  const draft = await getOwnedFormDraft(ctx, submissionVersionId);
  if (draft.revision) {
    return saveRevisionCategorize(draft);
  }
  const check = await dbCheckCategorizeChoice(ctx.site.id, choice);
  if (!check.ok) {
    return check;
  }
  const { collectionId, kindId } = check.choice;
  const prisma = await getPrismaClient();
  const now = formatDate();
  await prisma.$transaction(async (tx) => {
    await dbUpdateDraftVersion(tx, draft, { date_modified: now });
    await tx.submission.update({
      where: { id: draft.submission.id },
      data: { collection_id: collectionId, kind_id: kindId, date_modified: now },
    });
  });
  return { ok: true };
}
