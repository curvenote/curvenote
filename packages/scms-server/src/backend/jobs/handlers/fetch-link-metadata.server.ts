import { JobStatus } from '@curvenote/scms-db';
import type { CreateJob } from '@curvenote/scms-core/server';
import { z } from 'zod';
import type { Context } from '../../context.server.js';
import {
  fetchLinkMetadata,
  isLinkMetadataCurrent,
  queueLinkMetadata,
} from '../../loaders/links/metadata.server.js';
import { dbUpdateJob } from './db.server.js';
import { FetchLinkMetadataPayloadSchema } from './schemas.server.js';

/**
 * FETCH_LINK_METADATA: fetches the keys in its payload that have no current row into the link
 * metadata cache, within the shared request limit, then completes with how many are found,
 * missing, failed or deferred. Keys another run fetched in the meantime are read, not fetched
 * again. A source that is down is not a failed job: its keys are `failed` rows, tried again the
 * next time something asks for them. Keys the request limit put off past the job's wait are
 * `deferred`, and queued again in a new job. A key whose fetch or write threw is `failed`, and not
 * queued again, so a key that fails the same way every time can't keep coming back.
 */
export async function fetchLinkMetadataHandler(_ctx: Context, data: CreateJob) {
  const parsed = FetchLinkMetadataPayloadSchema.safeParse(data.payload);
  if (!parsed.success) {
    return dbUpdateJob(data.id, {
      status: JobStatus.FAILED,
      message: `Invalid payload: ${z.prettifyError(parsed.error)}`,
    });
  }
  const { keys } = parsed.data;
  const putOff = new Set<string>();
  const rows = await fetchLinkMetadata(keys, { onDeferred: (key) => putOff.add(key) });
  const results = { found: 0, missing: 0, failed: 0, deferred: 0 };
  const deferred: string[] = [];
  const now = new Date();
  for (const key of keys) {
    const row = rows.get(key);
    if (putOff.has(key)) {
      results.deferred += 1;
      deferred.push(key);
    } else if (row && isLinkMetadataCurrent(row, now)) {
      results[row.status] += 1;
    } else {
      // Its fetch or write threw: logged by fetchLinkMetadata
      results.failed += 1;
    }
  }
  if (deferred.length > 0) {
    // This job is still RUNNING, so its own keys mustn't count as already queued
    await queueLinkMetadata(deferred, {
      invokedById: data.invoked_by_id,
      excludeJobId: data.id,
    }).catch((error) =>
      console.error('[links] could not queue deferred link metadata', {
        keys: deferred.length,
        error,
      }),
    );
  }
  return dbUpdateJob(data.id, {
    status: JobStatus.COMPLETED,
    message: `Link metadata for ${keys.length} keys: ${results.found} found, ${results.missing} missing, ${results.failed} failed, ${results.deferred} deferred`,
    results,
  });
}
