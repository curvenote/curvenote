import { createHash } from 'node:crypto';
import { scopes, siteSubmissionMetadataKey } from '@curvenote/scms-core/server';
import { Prisma, type WorkVersion } from '@curvenote/scms-db';
import type { SecureContext } from '../../../../context.server.js';
import { dangerouslyDeleteAllWorkVersionFiles } from '../../../../db.server.js';
import { getPrismaClient } from '../../../../prisma.server.js';
import { userHasWorkScope } from '../../../../scopes.helpers.server.js';
import {
  baseSeedDraftMetadataFromSource,
  cloneDraftWorkVersionFromSource,
} from '../../../../works/versions/cloneDraftWorkVersion.server.js';
import { dbGetUserWorkRoles } from '../../../works/get.server.js';
import {
  DRAFT_CHANGED,
  errorDraftChanged,
  errorNoLongerDraft,
  NO_LONGER_DRAFT,
  type FormDraft,
} from './access.server.js';
import { reopen } from './create.server.js';
import { draftLane } from './lane.server.js';
import { dbCarryWorkFields } from './carryWorkFields.server.js';
import { WORK_CHANGED } from './workFields.server.js';

const NO_PERMISSION = 'You do not have permission to add a version to this work';
const DRAFT_IN_PROGRESS =
  "You can't add files here, because this work has a new version with files in progress on its work page. You can still send the files below. To add files, finish that version on the work page, then choose Submit to a venue there again.";
const NEWER_VERSION =
  'This submission uses an older version of this work. You can send the files below, or start a new submission from the latest version to add files.';

type Refusal = { ok: false; message: string };

type Started = { ok: true };

type Ended = { ok: true; ended: boolean };

const REFUSAL_BY_STATUS: Record<number, string> = { 400: NO_LONGER_DRAFT, 409: DRAFT_CHANGED };

async function refusedWhenDraftMoved<T>(run: () => Promise<T>): Promise<T | Refusal> {
  try {
    return await run();
  } catch (error) {
    const message = error instanceof Response ? REFUSAL_BY_STATUS[error.status] : undefined;
    if (!message) {
      throw error;
    }
    return { ok: false, message };
  }
}

const RESERVED_KEY_NAMESPACE = '89be6583-0295-4fd6-95b0-fa1453463f96';

function nameBasedUuid(namespace: string, name: string): string {
  const hash = createHash('sha1')
    .update(Buffer.from(namespace.replace(/-/g, ''), 'hex'))
    .update(name)
    .digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20, 32),
  ].join('-');
}

type ReservingDraft = Pick<FormDraft, 'id' | 'work_version_id'>;

export function newVersionCdnKey(draft: ReservingDraft): string {
  return nameBasedUuid(RESERVED_KEY_NAMESPACE, `${draft.id}:${draft.work_version_id}`);
}

function draftVersionLockKey(workId: string): string {
  return `work-draft-version:${workId}`;
}

export async function userCanAddVersion(ctx: SecureContext, workId: string): Promise<boolean> {
  const workRoles = await dbGetUserWorkRoles(ctx.user.id, workId);
  return userHasWorkScope({ ...ctx.user, work_roles: workRoles }, scopes.work.id.update, workId);
}

async function dbReadDraftNow(tx: Prisma.TransactionClient, draft: FormDraft) {
  const current = await tx.submissionVersion.findUnique({
    where: { id: draft.id },
    select: { status: true, work_version_id: true, work_version: { select: { draft: true } } },
  });
  if (current?.status !== 'DRAFT') {
    throw errorNoLongerDraft();
  }
  return current;
}

async function dbIsLatestConfirmed(
  tx: Prisma.TransactionClient,
  workId: string,
  workVersionId: string,
): Promise<boolean> {
  const latest = await tx.workVersion.findFirst({
    where: { work_id: workId, draft: false },
    orderBy: { date_created: 'desc' },
    select: { id: true },
  });
  return latest?.id === workVersionId;
}

type DraftVersionRow = {
  id: string;
  cdn_key: string | null;
  metadata: unknown;
  _count: { submissionVersions: number };
};

async function dbWorkDraftVersions(
  tx: Prisma.TransactionClient,
  workId: string,
): Promise<DraftVersionRow[]> {
  return tx.workVersion.findMany({
    where: { work_id: workId, draft: true },
    select: {
      id: true,
      cdn_key: true,
      metadata: true,
      _count: { select: { submissionVersions: true } },
    },
  });
}

function isReplaceable(version: DraftVersionRow): boolean {
  return filePaths(version.metadata).length === 0 && version._count.submissionVersions === 0;
}

async function dbDeleteReplaceable(tx: Prisma.TransactionClient, drafts: DraftVersionRow[]) {
  if (drafts.length === 0) {
    return;
  }
  const deleted = await tx.workVersion.deleteMany({
    where: { id: { in: drafts.map(({ id }) => id) }, submissionVersions: { none: {} } },
  });
  if (deleted.count !== drafts.length) {
    throw errorDraftChanged();
  }
}

type StartingVersion = { workId: string; workVersionId: string };

async function dbStartRefusal(
  tx: Prisma.TransactionClient,
  drafts: DraftVersionRow[],
  { workId, workVersionId }: StartingVersion,
): Promise<string | undefined> {
  if (!drafts.every(isReplaceable)) {
    return DRAFT_IN_PROGRESS;
  }
  const latest = await dbIsLatestConfirmed(tx, workId, workVersionId);
  if (!latest) {
    return NEWER_VERSION;
  }
  return undefined;
}

export async function draftVersionRefusal(draft: FormDraft): Promise<string | undefined> {
  const prisma = await getPrismaClient();
  const drafts = await dbWorkDraftVersions(prisma, draft.workId);
  if (drafts.some((version) => version.cdn_key === newVersionCdnKey(draft))) {
    return undefined;
  }
  return dbStartRefusal(prisma, drafts, {
    workId: draft.workId,
    workVersionId: draft.work_version_id,
  });
}

function withSiteMarker(siteName: string, from: string) {
  return (sourceMetadata: unknown) => ({
    ...baseSeedDraftMetadataFromSource(sourceMetadata),
    [siteSubmissionMetadataKey(siteName)]: { from },
  });
}

type StartRequest = { ctx: SecureContext; draft: FormDraft; siteName: string };

async function dbStartDraftVersion(
  tx: Prisma.TransactionClient,
  { ctx, draft, siteName }: StartRequest,
): Promise<Started | Refusal> {
  const lockKey = draftVersionLockKey(draft.workId);
  await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);
  const current = await dbReadDraftNow(tx, draft);
  if (current.work_version.draft) {
    return { ok: true };
  }
  const onVersion = { id: draft.id, work_version_id: current.work_version_id };
  const drafts = await dbWorkDraftVersions(tx, draft.workId);
  const leftover = drafts.find((version) => version.cdn_key === newVersionCdnKey(onVersion));
  if (leftover) {
    await reopen(tx, onVersion, leftover.id);
    return { ok: true };
  }
  const refused = await dbStartRefusal(tx, drafts, {
    workId: draft.workId,
    workVersionId: current.work_version_id,
  });
  if (refused) {
    return { ok: false, message: refused };
  }
  await dbDeleteReplaceable(tx, drafts);
  const cloned = await cloneDraftWorkVersionFromSource(ctx, {
    workId: draft.workId,
    sourceWorkVersionId: current.work_version_id,
    source: 'submission-files',
    cdnKey: newVersionCdnKey(onVersion),
    seedMetadataFromSource: withSiteMarker(siteName, current.work_version_id),
    tx,
  });
  await reopen(tx, onVersion, cloned.workVersionId);
  return { ok: true };
}

export async function startDraftVersion(
  ctx: SecureContext,
  draft: FormDraft,
  siteName: string,
): Promise<Started | Refusal> {
  const allowed = await userCanAddVersion(ctx, draft.workId);
  if (!allowed) {
    return { ok: false, message: NO_PERMISSION };
  }
  const prisma = await getPrismaClient();
  return refusedWhenDraftMoved(() =>
    prisma.$transaction((tx) => dbStartDraftVersion(tx, { ctx, draft, siteName })),
  );
}

type VersionFiles = { cdn_key: string | null; metadata: unknown };

function filePaths(metadata: unknown): string[] {
  const files = (metadata as { files?: unknown } | null)?.files;
  if (!files || typeof files !== 'object') {
    return [];
  }
  return Object.values(files).flatMap((file) => {
    const path = (file as { path?: unknown } | null)?.path;
    if (typeof path !== 'string') {
      return [];
    }
    return [path];
  });
}

export function addedFilePaths(version: VersionFiles): string[] {
  if (!version.cdn_key) {
    return [];
  }
  const prefix = `${version.cdn_key}/`;
  return filePaths(version.metadata).filter((path) => path.startsWith(prefix));
}

function startedFrom(metadata: unknown, siteName: string): string | null {
  const marker = (metadata as Record<string, { from?: unknown } | undefined> | null)?.[
    siteSubmissionMetadataKey(siteName)
  ];
  if (typeof marker?.from !== 'string') {
    return null;
  }
  return marker.from;
}

type EndedVersion = { ok: true; version: WorkVersion | null };

async function dbEndDraftVersion(
  tx: Prisma.TransactionClient,
  draft: FormDraft,
  siteName: string,
): Promise<EndedVersion | Refusal> {
  const lockKey = draftVersionLockKey(draft.workId);
  await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);
  const current = await dbReadDraftNow(tx, draft);
  if (!current.work_version.draft) {
    return { ok: true, version: null };
  }
  const version = await tx.workVersion.findUnique({
    where: { id: current.work_version_id },
    include: { submissionVersions: { select: { id: true } } },
  });
  if (!version || addedFilePaths(version).length > 0) {
    return { ok: true, version: null };
  }
  const from = startedFrom(version.metadata, siteName);
  const sharedWithOthers = version.submissionVersions.some((other) => other.id !== draft.id);
  if (!from || sharedWithOthers) {
    return { ok: true, version: null };
  }
  const source = await tx.workVersion.findFirst({
    where: { id: from, work_id: draft.workId },
    select: { id: true },
  });
  if (!source) {
    return { ok: true, version: null };
  }
  const carried = await dbCarryWorkFields(tx, { from: version, workVersionId: from });
  if (!carried) {
    return { ok: false, message: WORK_CHANGED };
  }
  await reopen(tx, { id: draft.id, work_version_id: version.id }, from);
  const deleted = await tx.workVersion.deleteMany({
    where: { id: version.id, submissionVersions: { none: {} } },
  });
  if (deleted.count === 0) {
    throw errorDraftChanged();
  }
  return { ok: true, version };
}

export async function endDraftVersionIfEmpty(
  ctx: SecureContext,
  draft: FormDraft,
  siteName: string,
): Promise<Ended | Refusal> {
  if (draftLane(draft) !== 'new-version') {
    return { ok: true, ended: false };
  }
  const prisma = await getPrismaClient();
  const result = await refusedWhenDraftMoved(() =>
    prisma.$transaction((tx) => dbEndDraftVersion(tx, draft, siteName)),
  );
  if (!result.ok) {
    return result;
  }
  if (!result.version) {
    return { ok: true, ended: false };
  }
  await dangerouslyDeleteAllWorkVersionFiles(ctx, [result.version]);
  return { ok: true, ended: true };
}

export async function dbReturnUnsubmittedVersionToDraft(
  workVersionId: string,
  submissionVersionId: string,
): Promise<boolean> {
  const prisma = await getPrismaClient();
  const returned = await prisma.workVersion.updateMany({
    where: {
      id: workVersionId,
      submissionVersions: { some: { id: submissionVersionId, status: 'DRAFT' } },
    },
    data: { draft: true },
  });
  return returned.count > 0;
}
