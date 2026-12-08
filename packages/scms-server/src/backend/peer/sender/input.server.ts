import { readFilesAnswers } from '@curvenote/scms-core/server';
import type { PeerWorkFields, SubmitFile } from '@curvenote/scms-peer';
import type { SubmitInput } from '@curvenote/submission-sender';
import type { Context } from '../../context.server.js';
import { dbGetDraftWorkFiles } from '../../loaders/sites/submissions/drafts/files.server.js';
import { getPrismaClient } from '../../prisma.server.js';
import { StorageBackend } from '../../storage/backend.server.js';
import { KnownBuckets } from '../../storage/constants.server.js';
import { File as StorageFile } from '../../storage/file.server.js';
import { resolveBucketForCdn } from '../../storage/resolveBucketForCdn.server.js';
import { answeredFiles, type AnsweredFile } from './files.js';
import { submittedVersions } from './submitted.server.js';

type FilesToSign = { cdn: string; files: AnsweredFile[] };

async function signedFiles(
  ctx: Context,
  { cdn, files }: FilesToSign,
  backend?: StorageBackend,
): Promise<SubmitFile[]> {
  const storage = backend ?? new StorageBackend(ctx, [KnownBuckets.prv, KnownBuckets.pub]);
  const bucket = resolveBucketForCdn(ctx, storage, cdn);
  const signed: SubmitFile[] = [];
  for (const { path, name, slot, label } of files) {
    const url = await new StorageFile(storage, path, bucket).sign();
    signed.push({ name, label, slot, url });
  }
  return signed;
}

async function readVersion(submissionVersionId: string) {
  const prisma = await getPrismaClient();
  return prisma.submissionVersion.findUniqueOrThrow({
    where: { id: submissionVersionId },
    select: {
      id: true,
      submission_id: true,
      metadata: true,
      work_version: {
        select: {
          id: true,
          cdn: true,
          title: true,
          description: true,
          authors: true,
          author_details: true,
          date: true,
        },
      },
    },
  });
}

function formOf(metadata: unknown): unknown {
  return (metadata as { form?: unknown } | null)?.form ?? {};
}

export async function buildSubmitInput(
  submissionVersionId: string,
  ctx: Context,
  backend?: StorageBackend,
): Promise<SubmitInput> {
  const sv = await readVersion(submissionVersionId);
  const submitted = await submittedVersions(sv.submission_id);
  const version = submitted.findIndex(({ id }) => id === sv.id) + 1;
  if (version === 0) {
    throw new Error(`Submission version ${sv.id} has not been submitted`);
  }
  const {
    id: workVersionId,
    cdn,
    title,
    description,
    authors,
    author_details,
    date,
  } = sv.work_version;
  if (!cdn) {
    throw new Error(`Work version ${workVersionId} has no storage location`);
  }
  const work: PeerWorkFields = { title, description, authors, author_details, date };
  const workFiles = await dbGetDraftWorkFiles(workVersionId);
  const files = answeredFiles(workFiles, readFilesAnswers(sv.metadata));
  const signed = await signedFiles(ctx, { cdn, files }, backend);
  return {
    aRef: sv.submission_id,
    version,
    versionId: sv.id,
    metadata: { work, form: formOf(sv.metadata) },
    files: signed,
  };
}
