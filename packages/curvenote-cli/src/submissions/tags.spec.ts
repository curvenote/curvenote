import { describe, expect, test } from 'vitest';
import type { SubmissionsListItemDTO } from '@curvenote/common';
import type { ISession } from '../session/types.js';
import { applySubmissionTags, filterBySubmissionTag } from './tags.js';

function sessionResponding(status: number, body: unknown) {
  const response = { status, ok: false, statusText: '', json: async () => body };
  return {
    config: { apiUrl: 'https://api.test', adminUrl: 'https://admin.test' },
    log: { debug: () => undefined },
    getHeaders: async () => ({}),
    fetch: async () => response,
  } as unknown as ISession;
}

const target = { venue: 'scipy', submissionId: 's1', tags: ['ab'] };

describe('applySubmissionTags', () => {
  test('a non-admin is told the submission tags were not changed', async () => {
    const session = sessionResponding(404, { message: 'Not found.' });
    await expect(applySubmissionTags(session, target)).rejects.toThrow(
      'You need to be an admin of "scipy" to set submission tags. Its submission tags were not changed.',
    );
  });

  test('another failure gives the server reason and where to set the tags without resubmitting', async () => {
    const session = sessionResponding(400, {
      message: 'tag "ab" is too short: a tag needs at least 3 letters or digits',
    });
    await expect(applySubmissionTags(session, target)).rejects.toThrow(
      'Could not set submission tags: tag "ab" is too short: a tag needs at least 3 letters or digits. Its submission tags were not changed. Set them at https://admin.test/app/sites/scipy/submissions/s1 instead of submitting again.',
    );
  });

  test('a server reason that ends in a period is not doubled', async () => {
    const session = sessionResponding(401, { message: 'Not Authorized.' });
    await expect(applySubmissionTags(session, target)).rejects.toThrow(
      'Could not set submission tags: Not Authorized. Its submission tags were not changed. Set them at https://admin.test/app/sites/scipy/submissions/s1 instead of submitting again.',
    );
  });
});

function item(id: string, name: string, label: string) {
  return { id, submission_tags: [{ name, label }] } as SubmissionsListItemDTO;
}

const blogPost = item('s1', 'blog-post', 'Blog Post');
const tutorial = item('s2', 'tutorial', 'Tutorial');
const untagged = { id: 's3' } as SubmissionsListItemDTO;
const items = [blogPost, tutorial, untagged];

describe('filterBySubmissionTag', () => {
  test('matches a tag name', () => {
    expect(filterBySubmissionTag(items, 'blog-post')).toEqual([blogPost]);
  });

  test('ignores case', () => {
    expect(filterBySubmissionTag(items, 'BLOG-POST')).toEqual([blogPost]);
  });

  test('matches a tag label', () => {
    expect(filterBySubmissionTag(items, 'blog post')).toEqual([blogPost]);
  });

  test('returns nothing for an unknown tag', () => {
    expect(filterBySubmissionTag(items, 'missing')).toEqual([]);
  });
});
