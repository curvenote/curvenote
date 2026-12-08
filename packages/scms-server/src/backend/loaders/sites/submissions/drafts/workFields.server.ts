import { formatDate } from '@curvenote/common';
import { correspondingAuthor } from '@curvenote/check-definitions';
import type { Prisma } from '@curvenote/scms-db';
import {
  readWorkFields,
  writeWorkFields,
  type StepCheck,
  type WorkContact,
  type WorkFieldsChange,
  type WorkVersionFields,
} from '@curvenote/scms-core/server';
import { getPrismaClient } from '../../../../prisma.server.js';
import type { SiteContext } from '../../../../context.site.server.js';
import { dbUpdateDraftVersion, getOwnedFormDraft } from './access.server.js';
import { dbGetDraftWorkVersion } from './workChecks.server.js';

function contactOf(version: WorkVersionFields): WorkContact {
  const { authors } = readWorkFields(version);
  const author = correspondingAuthor(authors);
  return author ? { authorIndex: authors.indexOf(author) } : {};
}

function withChange(version: WorkVersionFields, change: WorkFieldsChange): WorkVersionFields {
  const { phone, ...rest } = change;
  const edited = writeWorkFields(version, rest);
  return writeWorkFields(edited, { phone }, contactOf(edited));
}

export const WORK_CHANGED =
  'This work changed while you were saving. Reload the page and try again.';

const MAX_WRITE_ATTEMPTS = 5;

class WorkVersionChanged extends Error {}

type VersionWrite = {
  workVersionId: string;
  date_modified: string;
};

type EditFields = (version: WorkVersionFields) => WorkVersionFields | undefined;

export async function dbWriteVersionFields(
  tx: Prisma.TransactionClient,
  { workVersionId, date_modified }: VersionWrite,
  edit: EditFields,
): Promise<boolean> {
  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
    const version = await dbGetDraftWorkVersion(workVersionId, tx);
    const written = edit(version);
    if (!written) {
      return true;
    }
    const updated = await tx.workVersion.updateManyAndReturn({
      where: { id: workVersionId, occ: version.occ },
      data: {
        title: written.title ?? undefined,
        authors: written.authors,
        author_details: written.author_details as Prisma.InputJsonValue[],
        metadata: written.metadata as Prisma.InputJsonValue,
        occ: { increment: 1 },
        date_modified,
      },
    });
    if (updated.length > 0) {
      return true;
    }
  }
  return false;
}

type WriteWorkFields = {
  workVersionId: string;
  change: WorkFieldsChange;
  date_modified: string;
};

async function dbWriteWorkFields(
  tx: Prisma.TransactionClient,
  { workVersionId, change, date_modified }: WriteWorkFields,
) {
  const written = await dbWriteVersionFields(tx, { workVersionId, date_modified }, (version) =>
    withChange(version, change),
  );
  if (!written) {
    throw new WorkVersionChanged();
  }
}

type SaveWorkFields = {
  submissionVersionId: string;
  change: WorkFieldsChange;
};

export async function saveWorkFields(
  ctx: SiteContext,
  { submissionVersionId, change }: SaveWorkFields,
): Promise<StepCheck> {
  const draft = await getOwnedFormDraft(ctx, submissionVersionId);
  if (Object.values(change).every((value) => value === undefined)) {
    return { ok: true };
  }
  const prisma = await getPrismaClient();
  try {
    await prisma.$transaction(async (tx) => {
      const date_modified = formatDate();
      await dbUpdateDraftVersion(tx, draft, { date_modified });
      // Writes to the work version even once it is confirmed: editing after confirm is deliberate
      // until the metadata enhancement step decides how other submissions on it are protected.
      await dbWriteWorkFields(tx, { workVersionId: draft.work_version_id, change, date_modified });
    });
  } catch (error) {
    if (error instanceof WorkVersionChanged) {
      return { ok: false, message: WORK_CHANGED };
    }
    throw error;
  }
  return { ok: true };
}
