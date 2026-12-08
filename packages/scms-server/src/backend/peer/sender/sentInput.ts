import type { SubmitInput } from '@curvenote/submission-sender';

export type SentBody = { body: string; submission_version_id: string };

export function sentInput(row: SentBody): SubmitInput {
  const saved = JSON.parse(row.body) as Omit<SubmitInput, 'versionId'>;
  return { ...saved, versionId: row.submission_version_id };
}
