import { isDoiContentType } from '@curvenote/scms-core';
import type { DoiContentType } from '@curvenote/scms-core';
import type { DoiActor, DoiDeps, DoiFailure } from '../doi/types.js';
import { updateKindMapping } from '../doi/kinds.server.js';
import { NOT_FOUND, type RegistrationFailure } from './errors.js';

type EnableKindInput = {
  siteId: string;
  submissionId: string;
  actor: DoiActor;
  contentType: DoiContentType;
};

/**
 * Turns DOIs on for the submission's kind with the type the admin confirmed. A kind that already
 * has a type is never rewritten; the registration start refuses if it isn't the confirmed one.
 */
export async function enableKindForRegistration(
  deps: DoiDeps,
  input: EnableKindInput,
): Promise<{ ok: true } | RegistrationFailure | DoiFailure> {
  const submission = await deps.prisma.submission.findFirst({
    where: { id: input.submissionId, site_id: input.siteId },
    select: { kind: { select: { id: true, doi_content_type: true } } },
  });
  if (!submission) {
    return NOT_FOUND;
  }
  const { kind } = submission;
  if (isDoiContentType(kind.doi_content_type)) {
    return { ok: true };
  }
  const result = await updateKindMapping(deps, {
    siteId: input.siteId,
    actor: input.actor,
    kinds: [{ kindId: kind.id, doiContentType: input.contentType }],
  });
  return result.ok ? { ok: true } : result;
}
