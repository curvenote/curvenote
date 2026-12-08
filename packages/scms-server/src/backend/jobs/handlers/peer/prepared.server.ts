import type { PeerSentVersion } from '@curvenote/scms-db';
import type { Context } from '../../../context.server.js';
import { buildSubmitInput } from '../../../peer/sender/input.server.js';
import { ensureSentVersion, findSentVersion } from '../../../peer/sender/sent.server.js';
import type { StorageBackend } from '../../../storage/backend.server.js';
import { isTransientJobError } from '../../run/transientJobError.server.js';
import { closeAsNotSent, type SendTarget } from './target.server.js';

type PrepareJob = { ctx: Context; target: SendTarget; storage?: StorageBackend };

type Prepared = { ok: true; row: PeerSentVersion } | { ok: false; message: string };

const NOT_PREPARED = "Couldn't prepare the send";

async function savedOrBuilt(job: PrepareJob, origin: string): Promise<Prepared> {
  const { ctx, target, storage } = job;
  const saved = await findSentVersion(target.submissionVersionId, origin);
  if (saved && saved.state !== 'sending') {
    return { ok: false, message: `Already ${saved.state}` };
  }
  if (saved) {
    return { ok: true, row: saved };
  }
  if (target.status !== target.workflow.initialState) {
    return { ok: false, message: `The version is ${target.status}, no longer waiting to be sent` };
  }
  const input = await buildSubmitInput(target.submissionVersionId, ctx, storage);
  const row = await ensureSentVersion(input, origin);
  return { ok: true, row };
}

export async function preparedBody(job: PrepareJob, origin: string): Promise<Prepared> {
  try {
    const prepared = await savedOrBuilt(job, origin);
    return prepared;
  } catch (error) {
    if (isTransientJobError(error)) {
      throw error;
    }
    console.error('[peerSubmit] could not prepare the send', {
      submission_version_id: job.target.submissionVersionId,
      error,
    });
    await closeAsNotSent(job.target, NOT_PREPARED);
    return { ok: false, message: `${NOT_PREPARED}: ${String(error)}` };
  }
}
