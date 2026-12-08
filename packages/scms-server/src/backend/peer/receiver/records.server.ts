import { formatDate } from '@curvenote/common';
import type { Workflow } from '@curvenote/scms-core';
import { ActivityType, type Prisma } from '@curvenote/scms-db';
import { parseWorkFields } from '@curvenote/scms-peer';
import type { ReceivedVersion } from '@curvenote/submission-receiver';
import { uuidv7 } from 'uuidv7';
import { getConfig } from '../../../app-config.server.js';
import { dbCreateNewSubmission } from '../../loaders/sites/submissions/create.server.js';
import { KnownBuckets } from '../../storage/constants.server.js';
import { withReceivedBody } from './body.js';
import { addReceivedWorkVersion, createReceivedWork, type ReceivedWork } from './work.server.js';

export type ReceivingSite = { name: string; workflow: Workflow };

export type ReceivedRecordsInput = {
  site: ReceivingSite;
  version: ReceivedVersion;
  submissionId?: string;
};

export type ReceivedRecords = { submissionId: string; submissionVersionId: string };

type SubmissionInput = {
  site: ReceivingSite;
  work: ReceivedWork;
  metadata: Prisma.InputJsonObject;
};

async function siteDefaults(tx: Prisma.TransactionClient, siteName: string) {
  const site = await tx.site.findUnique({
    where: { name: siteName },
    select: {
      submissionKinds: { where: { default: true }, take: 1, select: { id: true } },
      collections: { where: { default: true }, take: 1, select: { id: true } },
    },
  });
  const kind = site?.submissionKinds[0];
  const collection = site?.collections[0];
  if (!kind || !collection) {
    throw new Error(`Site ${siteName} has no default submission kind and collection`);
  }
  return { kindId: kind.id, collectionId: collection.id };
}

async function createSubmission(
  tx: Prisma.TransactionClient,
  { site, work, metadata }: SubmissionInput,
): Promise<ReceivedRecords> {
  const { workVersionId } = await createReceivedWork(tx, work);
  const { kindId, collectionId } = await siteDefaults(tx, site.name);
  const owner = await tx.user.findUniqueOrThrow({ where: { id: work.ownerId } });
  const created = await dbCreateNewSubmission(
    owner,
    site.name,
    workVersionId,
    kindId,
    'PENDING',
    undefined,
    collectionId,
    metadata,
    undefined,
    tx,
  );
  const submissionVersionId = created.versions[0].id;
  const status = site.workflow.initialState;
  await tx.submissionVersion.update({
    where: { id: submissionVersionId },
    data: { status },
    select: { id: true },
  });
  await tx.activity.update({
    where: { id: created.activity[0].id },
    data: { status },
    select: { id: true },
  });
  return { submissionId: created.id, submissionVersionId };
}

async function addSubmissionVersion(
  tx: Prisma.TransactionClient,
  { submissionId, input }: { submissionId: string; input: SubmissionInput },
): Promise<ReceivedRecords> {
  const { site, work, metadata } = input;
  const submission = await tx.submission.findUniqueOrThrow({
    where: { id: submissionId },
    select: { work_id: true },
  });
  if (!submission.work_id) {
    throw new Error(`Submission ${submissionId} has no work to add a version to`);
  }
  const { workVersionId } = await addReceivedWorkVersion(tx, { workId: submission.work_id, work });
  const date = formatDate();
  const status = site.workflow.initialState;
  const submissionVersionId = uuidv7();
  await tx.submissionVersion.create({
    data: {
      id: submissionVersionId,
      date_created: date,
      date_modified: date,
      status,
      metadata,
      submitted_by: { connect: { id: work.ownerId } },
      work_version: { connect: { id: workVersionId } },
      submission: { connect: { id: submissionId } },
    },
    select: { id: true },
  });
  await tx.activity.create({
    data: {
      id: uuidv7(),
      date_created: date,
      date_modified: date,
      activity_by: { connect: { id: work.ownerId } },
      activity_type: ActivityType.SUBMISSION_VERSION_ADDED,
      status,
      submission: { connect: { id: submissionId } },
      submission_version: { connect: { id: submissionVersionId } },
      work_version: { connect: { id: workVersionId } },
    },
    select: { id: true },
  });
  return { submissionId, submissionVersionId };
}

export async function createReceivedRecords(
  { site, version, submissionId }: ReceivedRecordsInput,
  tx: Prisma.TransactionClient,
): Promise<ReceivedRecords> {
  const fields = parseWorkFields(version.metadata);
  if (!fields.ok) {
    throw new Error(`The received work is not valid: ${fields.issues.join('; ')}`);
  }
  const config = await getConfig();
  const work: ReceivedWork = {
    ownerId: config.api.submissionsServiceAccount.id,
    fields: fields.value,
    cdn: config.api.knownBucketInfoMap[KnownBuckets.prv]?.cdn ?? null,
  };
  const input = { site, work, metadata: withReceivedBody(null, version) };
  if (submissionId) {
    return addSubmissionVersion(tx, { submissionId, input });
  }
  return createSubmission(tx, input);
}
