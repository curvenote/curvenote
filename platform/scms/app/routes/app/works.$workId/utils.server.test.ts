// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { WorkVersionWithSubmissionVersions } from './types';
import { getUniqueSubmissions } from './utils.server';

function workVersionSentToLabSite(status: string) {
  return {
    id: 'wv-1',
    submissionVersions: [
      {
        id: 'sv-1',
        status,
        date_created: '2026-10-27T10:00:00.000Z',
        submission_id: 'sub-1',
        submission: { id: 'sub-1', date_created: '2026-10-27T10:00:00.000Z' },
      },
    ],
  } as unknown as WorkVersionWithSubmissionVersions;
}

describe('getUniqueSubmissions', () => {
  it('leaves out a submission whose only version is an INCOMPLETE CLI preview', () => {
    expect(getUniqueSubmissions([workVersionSentToLabSite('INCOMPLETE')])).toEqual([]);
  });

  it('keeps it when drafts are asked for', () => {
    const submissions = getUniqueSubmissions([workVersionSentToLabSite('INCOMPLETE')], {
      includeDrafts: true,
    });

    expect(submissions.map((submission) => submission.id)).toEqual(['sub-1']);
  });
});
