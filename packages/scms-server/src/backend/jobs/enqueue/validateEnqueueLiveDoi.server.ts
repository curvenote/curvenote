import type { EnqueueJobParams } from '@curvenote/scms-core';
import { KnownJobTypes } from '@curvenote/scms-core/server';
import { assertLiveDoiAllowsUnpublish } from '../liveDoi.server.js';

export async function validateEnqueueLiveDoi(params: EnqueueJobParams): Promise<void> {
  for (const job of [params, ...(params.dependents ?? [])]) {
    if (job.job_type !== KnownJobTypes.UNPUBLISH) continue;
    const submissionVersionId = job.payload?.submission_version_id;
    if (typeof submissionVersionId !== 'string') continue;
    await assertLiveDoiAllowsUnpublish({ submissionVersionId, invokedById: params.invoked_by_id });
  }
}
