import type { Context } from '../../context.server.js';
import type { CreateJob, ProfileJob } from '@curvenote/scms-core';
import { JobStatus } from '@curvenote/scms-db';
import { httpError, KnownJobTypes, coerceToObject } from '@curvenote/scms-core/server';
import type {
  ConverterPayload,
  WorkVersionPayload,
  WorkVersionMetadataPayload,
} from '@curvenote/common';
import { filterFilesToMystWebPackage, resolveMystWebSourcesPrefix } from '@curvenote/common';
import { uuidv7 } from 'uuidv7';
import { getPrismaClient } from '../../prisma.server.js';
import { CORE_TOKEN_PROFILES } from '../profiles/core.js';
import { issueJobCredential } from '../profiles/issue.server.js';
import { dispatchTokenAttributes } from '../tokenExchange/dispatch.server.js';
import { startConverterService } from '../processing/index.js';
import { workerJobUrl } from '../workerJobUrl.server.js';
import { signFilesInMetadata } from '../../files-metadata.server.js';
import { dbUpdateJob } from './db.server.js';
import { validate } from '../../../api.schemas.js';
import { CreateConverterTaskPayloadSchema } from './schemas.server.js';
import path from 'node:path';

const rollingLogEntry = (message: string, data: unknown) => ({ message, data });

/** Conversions that build from the version's MyST package rather than its Word file. */
const MYST_PACKAGE_CONVERSIONS = new Set<string>(['myst-curvenote-web', 'myst-curvenote-pdf']);

const WORD_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const DOCX_EXT = '.docx';

/** Normalize to ISO string (data layer may give Date; we always want string in the payload). */
function isoString(value: string | Date | null): string | null {
  if (value == null) return null;
  return typeof value === 'string' ? value : (value as Date).toISOString();
}

/**
 * Map workVersion row to task-converter WorkVersionPayload (snake_case).
 * Dates are normalized to ISO strings so the payload always has string dates.
 */
function workVersionToPayload(row: {
  id: string;
  work_id: string;
  date_created: string | Date;
  date_modified: string | Date;
  draft: boolean;
  cdn: string | null;
  cdn_key: string | null;
  title: string;
  description: string | null;
  authors: unknown;
  author_details: unknown;
  date: string | Date | null;
  doi: string | null;
  canonical: boolean | null;
  metadata: unknown;
  occ: number;
}): WorkVersionPayload {
  const metadata = row.metadata != null ? coerceToObject(row.metadata) : null;
  if (!metadata || typeof metadata !== 'object') {
    throw httpError(
      422,
      `Work version ${row.id} has no metadata; converter requires metadata.files`,
    );
  }
  const authors = Array.isArray(row.authors) ? row.authors : [];
  const authorDetails = Array.isArray(row.author_details) ? row.author_details : [];
  return {
    id: row.id,
    work_id: row.work_id,
    date_created: isoString(row.date_created) ?? '',
    date_modified: isoString(row.date_modified) ?? '',
    draft: row.draft,
    cdn: row.cdn,
    cdn_key: row.cdn_key,
    title: row.title,
    description: row.description,
    authors: authors as string[],
    author_details: authorDetails,
    date: isoString(row.date),
    doi: row.doi,
    canonical: row.canonical,
    metadata: metadata as WorkVersionMetadataPayload,
    occ: row.occ,
  };
}

/**
 * Derive a PDF export filename from workVersion.metadata.files.
 * Picks the first Word document (by MIME type or .docx extension) and
 * returns its basename with a .pdf extension. Returns undefined when
 * metadata.files is missing or no Word document is found.
 */
function deriveExportFilenameFromMetadata(
  metadata: WorkVersionMetadataPayload | null,
): string | undefined {
  if (!metadata || typeof metadata !== 'object') return undefined;
  const files = metadata.files;
  if (!files || typeof files !== 'object') return undefined;

  const entries = Object.values(files) as Array<{ type?: string; name?: string; path?: string }>;
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const type = entry.type;
    const name = entry.name ?? '';
    const pathStr = entry.path ?? '';
    const lowerName = name.toLowerCase();
    const lowerPath = pathStr.toLowerCase();

    const isWord =
      type === WORD_MIME || lowerName.endsWith(DOCX_EXT) || lowerPath.endsWith(DOCX_EXT);
    if (!isWord) continue;

    const rawBase = name || (pathStr ? path.basename(pathStr) : '');
    const base = rawBase.trim();
    if (!base) return undefined;

    if (base.toLowerCase().endsWith(DOCX_EXT)) {
      return `${base.slice(0, -DOCX_EXT.length)}.pdf`;
    }
    return `${base}.pdf`;
  }

  return undefined;
}

/**
 * The CONVERTER_TASK profile job, from database rows only: the job row and the work
 * version row it converts. The token reaches the job, the version (files and contains) and, when
 * the version stores files, uploads under its `cdn_key/`. No invoker → `invokedBy` '' (no person
 * to delegate: refused under `scoped`).
 */
export function converterProfileJob(
  job: { id: string; invoked_by_id: string | null },
  workVersion: { id: string; work_id: string; cdn: string | null; cdn_key: string | null },
): ProfileJob {
  return {
    id: job.id,
    type: KnownJobTypes.CONVERTER_TASK,
    invokedBy: job.invoked_by_id ?? '',
    workId: workVersion.work_id,
    workVersionId: workVersion.id,
    upload:
      workVersion.cdn && workVersion.cdn_key
        ? { cdn: workVersion.cdn, keyPrefix: workVersion.cdn_key }
        : undefined,
  };
}

/**
 * Converter-task job handler (async pattern).
 * Payload specifies target (e.g. pdf) and conversion_type; this implementation
 * handles PDF export (Docx → PDF).
 *
 * 1. Validates payload; loads work version (if not found, returns error).
 * 2. Assumes QUEUED job row already exists (created by enqueueAndDispatchJob).
 * 3. Builds converter payload (snake_case workVersion) and publishes to converter Pub/Sub.
 * 4. Updates job with rollingLog and messageId; returns job DBO.
 * Worker later PATCHes the job (status/results) using the handshake token.
 *
 * The worker's credential comes from `issueJobCredential`: a legacy handshake under the
 * default `api.machineTokenFormats.jobs.CONVERTER_TASK: legacy`, a job token under `scoped`. A
 * delegation refusal under `scoped` throws before anything is published, so the job fails with
 * its message. How it travels is `dispatchTokenAttributes`'s: the `handshake`
 * attribute by default, or `tokenExchange` when the worker exchanges its identity for it.
 */
export async function converterTaskHandler(ctx: Context, data: CreateJob) {
  const rollingLog: { message: string; data: unknown }[] = [];

  const payload = validate(CreateConverterTaskPayloadSchema, data.payload);
  rollingLog.push(
    rollingLogEntry('payload validated', { work_version_id: payload.work_version_id }),
  );

  const prisma = await getPrismaClient();
  const workVersionRow = await prisma.workVersion.findUnique({
    where: { id: payload.work_version_id },
  });
  if (!workVersionRow) {
    throw httpError(404, `Work version ${payload.work_version_id} not found`);
  }
  rollingLog.push(rollingLogEntry('work version loaded', workVersionRow.id));

  const job = await prisma.job.findUnique({ where: { id: data.id } });
  if (!job) {
    throw httpError(404, `Job ${data.id} not found`);
  }
  rollingLog.push(rollingLogEntry('job loaded', job.id));

  // Prefer linking at enqueue (QUEUED visible immediately). Keep create-if-missing for
  // legacy/direct dispatches that skipped enqueueAndDispatchJob.
  const existingLink = await prisma.linkedJob.findFirst({
    where: { job_id: job.id },
    select: { id: true },
  });
  if (!existingLink) {
    await prisma.linkedJob.create({
      data: {
        id: uuidv7(),
        date_created: job.date_created,
        job_id: job.id,
        work_version_id: payload.work_version_id,
      },
      select: { id: true },
    });
  }

  const workVersionPayload = workVersionToPayload(workVersionRow);
  if (workVersionPayload.metadata) {
    // myst-curvenote-web and myst-curvenote-pdf: send only Foundry package files under
    // sourcesPrefix (default sources/myst). Do not merge general SCMS files (DOCX media, etc.)
    // into the converter payload.
    if (MYST_PACKAGE_CONVERSIONS.has(payload.conversion_type)) {
      const meta = workVersionPayload.metadata as WorkVersionMetadataPayload & {
        foundry?: { files?: Record<string, unknown> };
        files?: Record<string, unknown>;
      };
      const sourcesPrefix = resolveMystWebSourcesPrefix(meta);
      const cdnKey = workVersionRow.cdn_key?.trim() ?? '';
      const foundryFiles =
        meta.foundry?.files && typeof meta.foundry.files === 'object' ? meta.foundry.files : {};
      const preferred = Object.keys(foundryFiles).length > 0 ? foundryFiles : (meta.files ?? {});
      meta.files = filterFilesToMystWebPackage(preferred, sourcesPrefix, cdnKey);
    }
    const signedMetadata = await signFilesInMetadata(
      workVersionPayload.metadata as Parameters<typeof signFilesInMetadata>[0],
      workVersionRow.cdn ?? '',
      ctx,
    );
    workVersionPayload.metadata = signedMetadata as WorkVersionMetadataPayload;
  }

  const filename =
    payload.target === 'pdf'
      ? deriveExportFilenameFromMetadata(workVersionPayload.metadata)
      : undefined;

  const converterPayload: ConverterPayload = {
    taskId: job.id,
    target: payload.target,
    conversionType: payload.conversion_type,
    workVersion: workVersionPayload,
    ...(filename ? { filename } : {}),
  };
  rollingLog.push(rollingLogEntry('converter payload built', { taskId: job.id }));

  const jobUrl = workerJobUrl(ctx, `/jobs/${job.id}`);
  if (!ctx.user?.id) {
    throw httpError(401, 'Converter task job requires an authenticated user');
  }
  const profile = CORE_TOKEN_PROFILES.CONVERTER_TASK;
  const profileJob = converterProfileJob(job, workVersionRow);
  // The handshake attribute (bearer, the default), or tokenExchange for a worker that
  // exchanges its identity for the job token (both, exchange)
  const tokenAttributes = await dispatchTokenAttributes({
    ctx,
    profile,
    profileJob,
    mintBearer: async () => (await issueJobCredential(ctx, profileJob, profile)).token,
  });
  const attributes = {
    ...tokenAttributes,
    jobUrl,
    userId: ctx.user.id,
  };

  const messageId = await startConverterService(
    attributes,
    converterPayload as Record<string, unknown>,
  );
  rollingLog.push(rollingLogEntry('Message published to Pub/Sub', { messageId }));

  const updated = await dbUpdateJob(job.id, {
    status: JobStatus.RUNNING,
    message: 'Converter task message published to converter',
    results: {
      rollingLog,
      pubsubMessageId: messageId,
    },
  });
  return updated;
}
