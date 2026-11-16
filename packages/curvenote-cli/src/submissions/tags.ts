import type { SubmissionsListItemDTO, TagRefDTO } from '@curvenote/common';
import type { ISession } from '../session/types.js';
import { postToUrl } from '../utils/api.js';

export type SubmissionTagsTarget = { venue: string; submissionId: string; tags: string[] };

export async function applySubmissionTags(session: ISession, target: SubmissionTagsTarget) {
  const { venue, submissionId, tags } = target;
  const url = `${session.config.apiUrl}/sites/${venue}/submissions/${submissionId}/tags`;
  const resp = await postToUrl(session, url, { tags }, { method: 'PUT' });
  const unchanged = 'Its submission tags were not changed.';
  if (resp.status === 404) {
    throw new Error(`You need to be an admin of "${venue}" to set submission tags. ${unchanged}`);
  }
  if (!resp.ok) {
    const body = (await resp.json().catch(() => ({}))) as { message?: string };
    const reason = (body.message ?? resp.statusText).replace(/\.$/, '');
    const adminPage = `${session.config.adminUrl}/app/sites/${venue}/submissions/${submissionId}`;
    throw new Error(
      `Could not set submission tags: ${reason}. ${unchanged} Set them at ${adminPage} instead of submitting again.`,
    );
  }
  const json = (await resp.json()) as { submission_tags: TagRefDTO[] };
  const labels = json.submission_tags.map((t) => t.label).join(', ');
  session.log.info(`🏷️  Submission tags: ${labels || 'none'}`);
}

export function filterBySubmissionTag(
  items: SubmissionsListItemDTO[],
  tag: string,
): SubmissionsListItemDTO[] {
  const wanted = tag.toLowerCase();
  return items.filter((item) =>
    (item.submission_tags ?? []).some((t) => t.name === wanted || t.label.toLowerCase() === wanted),
  );
}
