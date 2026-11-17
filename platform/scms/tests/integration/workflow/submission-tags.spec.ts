/* eslint-disable import/no-extraneous-dependencies */
import { describe, test, expect, beforeEach } from 'vitest';
import { TAG_LABEL_MAX_LENGTH } from '@curvenote/scms-core';
import type { SiteRole } from '@curvenote/scms-db';
import { getPrismaClient, sites } from '@curvenote/scms-server';
import { createTestData, type TestData } from '../helpers/mocks';
import { uuidv7 } from 'uuidv7';

import { listPublishedWorks } from '../../../app/routes/api/v1.sites.$siteName.works/db.server';

describe('Submission tags schema', () => {
  let testData: TestData;

  beforeEach(async () => {
    testData = await createTestData('ADMIN' as SiteRole);
  });

  test('a tag is site scoped and joins a submission', async () => {
    const prisma = await getPrismaClient();
    const now = new Date().toISOString();

    const tag = await prisma.tag.create({
      data: {
        id: uuidv7(),
        name: 'blog-post',
        label: 'Blog Post',
        date_created: now,
        site: { connect: { id: testData.siteId } },
      },
    });

    await prisma.tagsInSubmissions.create({
      data: {
        id: uuidv7(),
        date_created: now,
        tag: { connect: { id: tag.id } },
        submission: { connect: { id: testData.submissionId } },
      },
    });

    const submission = await prisma.submission.findUniqueOrThrow({
      where: { id: testData.submissionId },
      select: { tags: { select: { tag: { select: { name: true, label: true } } } } },
    });

    expect(submission.tags).toEqual([{ tag: { name: 'blog-post', label: 'Blog Post' } }]);
  });

  test('the same name cannot be used twice on one site', async () => {
    const prisma = await getPrismaClient();
    const now = new Date().toISOString();
    const data = {
      name: 'blog-post',
      label: 'Blog Post',
      date_created: now,
      site: { connect: { id: testData.siteId } },
    };

    await prisma.tag.create({ data: { id: uuidv7(), ...data } });

    await expect(prisma.tag.create({ data: { id: uuidv7(), ...data } })).rejects.toMatchObject({
      code: 'P2002',
    });
  });

  test('the same name can be used on two different sites', async () => {
    const prisma = await getPrismaClient();
    const other = await createTestData('ADMIN' as SiteRole);
    const now = new Date().toISOString();

    const first = await prisma.tag.create({
      data: {
        id: uuidv7(),
        name: 'blog-post',
        label: 'Blog Post',
        date_created: now,
        site: { connect: { id: testData.siteId } },
      },
    });

    const second = await prisma.tag.create({
      data: {
        id: uuidv7(),
        name: 'blog-post',
        label: 'Blog Post',
        date_created: now,
        site: { connect: { id: other.siteId } },
      },
    });

    expect(second.id).not.toBe(first.id);
    expect(second.name).toBe(first.name);
  });
});

describe('assignTagToSubmission', () => {
  let testData: TestData;

  beforeEach(async () => {
    testData = await createTestData('ADMIN' as SiteRole);
  });

  test('creates the tag from a label and assigns it', async () => {
    const { tag, changed } = await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { label: 'Blog Post' },
    });

    expect(tag).toMatchObject({ name: 'blog-post', label: 'Blog Post' });
    expect(changed).toBe(true);

    const assigned = await sites.tags.dbListTagsForSubmission(testData.submissionId);
    expect(assigned).toEqual([tag]);
  });

  test('reuses an existing tag with the same derived name', async () => {
    const first = await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { label: 'Blog Post' },
    });
    const second = await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { label: 'blog post' },
    });

    expect(second.tag.id).toBe(first.tag.id);
    const catalog = await sites.tags.dbListSiteTags(testData.siteId);
    expect(catalog).toHaveLength(1);
  });

  test('a repeated assignment does not duplicate the join row', async () => {
    const { tag } = await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { label: 'Blog Post' },
    });
    const repeat = await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { tagId: tag.id },
    });

    // The repeat is a no-op: callers key their side effects off `changed`.
    expect(repeat.changed).toBe(false);
    const assigned = await sites.tags.dbListTagsForSubmission(testData.submissionId);
    expect(assigned).toHaveLength(1);
  });

  test('rejects a short label', async () => {
    // `httpError` rejects with a Response, not an Error, so assert on status.
    await expect(
      sites.tags.assignTagToSubmission({
        siteId: testData.siteId,
        submissionId: testData.submissionId,
        userId: testData.userId,
        input: { label: 'ab' },
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  test('rejects a tag from another site', async () => {
    const other = await createTestData('ADMIN' as SiteRole);
    const foreign = await sites.tags.assignTagToSubmission({
      siteId: other.siteId,
      submissionId: other.submissionId,
      userId: other.userId,
      input: { label: 'Blog Post' },
    });

    await expect(
      sites.tags.assignTagToSubmission({
        siteId: testData.siteId,
        submissionId: testData.submissionId,
        userId: testData.userId,
        input: { tagId: foreign.tag.id },
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  test('writes one SUBMISSION_TAGS_CHANGE activity per change', async () => {
    const prisma = await getPrismaClient();
    const { tag } = await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { label: 'Blog Post' },
    });
    await sites.tags.removeTagFromSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      tagId: tag.id,
    });

    const activity = await prisma.activity.findMany({
      where: { submission_id: testData.submissionId, activity_type: 'SUBMISSION_TAGS_CHANGE' },
      // `date_created` is a millisecond-precision string; the add and the remove
      // above can land in the same millisecond, which leaves no deterministic
      // tiebreaker. `id` is a uuidv7, whose string form sorts lexically in
      // creation order, so order by `id` instead.
      orderBy: { id: 'asc' },
      select: { data: true },
    });

    expect(activity).toHaveLength(2);
    expect(activity[0].data).toMatchObject({ action: 'added', tag: { name: 'blog-post' } });
    expect(activity[1].data).toMatchObject({ action: 'removed', tag: { name: 'blog-post' } });
  });
});

describe('removeTagFromSubmission', () => {
  let testData: TestData;

  beforeEach(async () => {
    testData = await createTestData('ADMIN' as SiteRole);
  });

  test('removes the assignment and keeps the tag in the catalog', async () => {
    const { tag } = await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { label: 'Blog Post' },
    });

    const removed = await sites.tags.removeTagFromSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      tagId: tag.id,
    });

    expect(removed.changed).toBe(true);
    expect(await sites.tags.dbListTagsForSubmission(testData.submissionId)).toEqual([]);
    expect(await sites.tags.dbListSiteTags(testData.siteId)).toEqual([tag]);
  });

  test('a redundant remove reports changed false and writes no activity', async () => {
    const prisma = await getPrismaClient();
    const { tag } = await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { label: 'Blog Post' },
    });
    const params = {
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      tagId: tag.id,
    };

    await sites.tags.removeTagFromSubmission(params);
    const second = await sites.tags.removeTagFromSubmission(params);

    expect(second.changed).toBe(false);
    expect(second.tag).toEqual(tag);
    const activity = await prisma.activity.count({
      where: { submission_id: testData.submissionId, activity_type: 'SUBMISSION_TAGS_CHANGE' },
    });
    expect(activity).toBe(2);
  });

  test('a change bumps Submission.date_modified', async () => {
    const prisma = await getPrismaClient();
    const before = await prisma.submission.findUniqueOrThrow({
      where: { id: testData.submissionId },
      select: { date_modified: true },
    });

    const { tag } = await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { label: 'Blog Post' },
    });

    const after = await prisma.submission.findUniqueOrThrow({
      where: { id: testData.submissionId },
      select: { date_modified: true },
    });
    expect(after.date_modified > before.date_modified).toBe(true);
    expect(tag.name).toBe('blog-post');
  });

  test('rejects a label over the maximum length', async () => {
    await expect(
      sites.tags.assignTagToSubmission({
        siteId: testData.siteId,
        submissionId: testData.submissionId,
        userId: testData.userId,
        input: { label: 'a'.repeat(TAG_LABEL_MAX_LENGTH + 1) },
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe('HTTP-shaped tag contracts', () => {
  let testData: TestData;

  beforeEach(async () => {
    testData = await createTestData('ADMIN' as SiteRole);
  });

  test('sites.get returns a catalog containing the site tags', async () => {
    const { tag } = await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { label: 'Blog Post' },
    });

    const site = await sites.get(testData.context, testData.siteName);
    expect(site.tags).toEqual([{ name: tag.name, label: tag.label }]);
  });

  test('published.get returns submission_tags and leaves version tags as string[]', async () => {
    await publishExistingSubmission(testData, ['preprint']);
    const { tag } = await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { label: 'Blog Post' },
    });

    const dto = await sites.submissions.published.get(testData.context, testData.workId);
    expect(dto).not.toBeNull();
    expect(dto!.submission_tags).toEqual([{ name: tag.name, label: tag.label }]);
    expect(dto!.tags).toEqual(['preprint']);
    expect(dto!.tags!.every((value) => typeof value === 'string')).toBe(true);
  });
});

describe('public works listing', () => {
  let testData: TestData;

  beforeEach(async () => {
    testData = await createTestData('ADMIN' as SiteRole);
  });

  test('each item carries its submission tags, ordered by label, apart from version tags', async () => {
    await publishExistingSubmission(testData, ['preprint']);
    for (const label of ['Tutorial', 'Blog Post']) {
      await sites.tags.assignTagToSubmission({
        siteId: testData.siteId,
        submissionId: testData.submissionId,
        userId: testData.userId,
        input: { label },
      });
    }

    const listing = await listPublishedWorks(testData.context, [], {}, { page: 0, limit: 10 });

    expect(listing.items).toHaveLength(1);
    expect(listing.items[0].submission_tags).toEqual([
      { name: 'blog-post', label: 'Blog Post' },
      { name: 'tutorial', label: 'Tutorial' },
    ]);
    expect(listing.items[0].tags).toEqual(['preprint']);
  });

  test('matches the submission tags of the published endpoint', async () => {
    await publishExistingSubmission(testData);
    await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { label: 'Blog Post' },
    });

    const listing = await listPublishedWorks(testData.context, [], {}, { page: 0, limit: 10 });
    const published = await sites.submissions.published.get(testData.context, testData.workId);

    expect(listing.items[0].submission_tags).toEqual(published!.submission_tags);
  });

  test('a removed tag no longer appears', async () => {
    await publishExistingSubmission(testData);
    const { tag } = await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { label: 'Blog Post' },
    });
    await sites.tags.removeTagFromSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      tagId: tag.id,
    });

    const listing = await listPublishedWorks(testData.context, [], {}, { page: 0, limit: 10 });

    expect(listing.items[0].submission_tags).toEqual([]);
  });

  test('an untagged submission has an empty list', async () => {
    await publishExistingSubmission(testData);

    const listing = await listPublishedWorks(testData.context, [], {}, { page: 0, limit: 10 });

    expect(listing.items[0].submission_tags).toEqual([]);
  });
});

describe('dbListSiteTagsForCatalog', () => {
  let testData: TestData;

  beforeEach(async () => {
    testData = await createTestData('ADMIN' as SiteRole);
  });

  test('includes date_created and still sorts by label', async () => {
    await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { label: 'Zebra' },
    });
    await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { label: 'Apple' },
    });

    const catalog = await sites.tags.dbListSiteTagsForCatalog(testData.siteId);
    expect(catalog.map((row) => row.label)).toEqual(['Apple', 'Zebra']);
    expect(catalog[0]?.date_created).toEqual(expect.any(String));
    expect(catalog[0]?.date_created.length).toBeGreaterThan(0);

    const picker = await sites.tags.dbListSiteTags(testData.siteId);
    expect(picker[0]).toEqual({
      id: catalog[0]?.id,
      name: catalog[0]?.name,
      label: catalog[0]?.label,
    });
    expect(picker[0]).not.toHaveProperty('date_created');
    expect(picker[0]).not.toHaveProperty('submission_count');
  });

  test('counts every submission using the tag, listed or not', async () => {
    const prisma = await getPrismaClient();
    const submission = await prisma.submission.findUniqueOrThrow({
      where: { id: testData.submissionId },
      select: { is_listed: true },
    });
    expect(submission.is_listed).toBe(false);

    await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { label: 'Assigned' },
    });
    await sites.tags.createSiteTag({ siteId: testData.siteId, label: 'Unused' });

    const catalog = await sites.tags.dbListSiteTagsForCatalog(testData.siteId);
    expect(catalog.map((row) => [row.label, row.submission_count])).toEqual([
      ['Assigned', 1],
      ['Unused', 0],
    ]);
    expect(catalog[0]).not.toHaveProperty('_count');
  });
});

describe('createSiteTag', () => {
  let testData: TestData;

  beforeEach(async () => {
    testData = await createTestData('ADMIN' as SiteRole);
  });

  test('derives name from the label and does not assign it', async () => {
    const tag = await sites.tags.createSiteTag({
      siteId: testData.siteId,
      label: 'Blog Post',
    });

    expect(tag).toMatchObject({ name: 'blog-post', label: 'Blog Post' });
    expect(await sites.tags.dbListSiteTags(testData.siteId)).toEqual([tag]);
    expect(await sites.tags.dbListTagsForSubmission(testData.submissionId)).toEqual([]);
  });

  test('rejects a duplicate derived name instead of reusing the row', async () => {
    const first = await sites.tags.createSiteTag({
      siteId: testData.siteId,
      label: 'Blog Post',
    });

    await expect(
      sites.tags.createSiteTag({ siteId: testData.siteId, label: 'blog post' }),
    ).rejects.toMatchObject({ status: 400, statusText: 'a tag with this name already exists' });

    expect(await sites.tags.dbListSiteTags(testData.siteId)).toEqual([first]);
  });

  test('rejects an empty label', async () => {
    await expect(
      sites.tags.createSiteTag({ siteId: testData.siteId, label: '   ' }),
    ).rejects.toMatchObject({ status: 400 });
  });

  test('rejects a label over the maximum length', async () => {
    await expect(
      sites.tags.createSiteTag({
        siteId: testData.siteId,
        label: 'a'.repeat(TAG_LABEL_MAX_LENGTH + 1),
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  test('rejects a label whose derived name is too short', async () => {
    await expect(
      sites.tags.createSiteTag({ siteId: testData.siteId, label: 'ab' }),
    ).rejects.toMatchObject({ status: 400 });
  });

  test('writes no SUBMISSION_TAGS_CHANGE activity', async () => {
    const prisma = await getPrismaClient();
    const before = await prisma.activity.count({
      where: { activity_type: 'SUBMISSION_TAGS_CHANGE' },
    });

    await sites.tags.createSiteTag({ siteId: testData.siteId, label: 'Blog Post' });

    const after = await prisma.activity.count({
      where: { activity_type: 'SUBMISSION_TAGS_CHANGE' },
    });
    expect(after).toBe(before);
  });
});

describe('updateSiteTagLabel', () => {
  let testData: TestData;

  beforeEach(async () => {
    testData = await createTestData('ADMIN' as SiteRole);
  });

  test('changes label and leaves name unchanged', async () => {
    const created = await sites.tags.createSiteTag({
      siteId: testData.siteId,
      label: 'Blog Post',
    });

    const updated = await sites.tags.updateSiteTagLabel({
      siteId: testData.siteId,
      tagId: created.id,
      label: 'Featured Post',
    });

    expect(updated).toEqual({ id: created.id, name: 'blog-post', label: 'Featured Post' });
  });

  test('allows two tags to share a display label', async () => {
    const first = await sites.tags.createSiteTag({
      siteId: testData.siteId,
      label: 'Blog Post',
    });
    const second = await sites.tags.createSiteTag({
      siteId: testData.siteId,
      label: 'Case Study',
    });

    const updated = await sites.tags.updateSiteTagLabel({
      siteId: testData.siteId,
      tagId: second.id,
      label: 'Blog Post',
    });

    expect(updated.label).toBe('Blog Post');
    expect(updated.name).toBe('case-study');
    expect(first.label).toBe('Blog Post');
    expect(first.name).toBe('blog-post');
  });

  test('rejects a tag from another site', async () => {
    const other = await createTestData('ADMIN' as SiteRole);
    const foreign = await sites.tags.createSiteTag({
      siteId: other.siteId,
      label: 'Blog Post',
    });

    await expect(
      sites.tags.updateSiteTagLabel({
        siteId: testData.siteId,
        tagId: foreign.id,
        label: 'Featured Post',
      }),
    ).rejects.toMatchObject({ status: 404 });
  });

  test('rejects an empty label', async () => {
    const created = await sites.tags.createSiteTag({
      siteId: testData.siteId,
      label: 'Blog Post',
    });

    await expect(
      sites.tags.updateSiteTagLabel({
        siteId: testData.siteId,
        tagId: created.id,
        label: '',
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
});

describe('deleteSiteTag', () => {
  let testData: TestData;

  beforeEach(async () => {
    testData = await createTestData('ADMIN' as SiteRole);
  });

  test('removes the tag and its join rows; other tags on the submission remain', async () => {
    const prisma = await getPrismaClient();
    const keep = await sites.tags.createSiteTag({
      siteId: testData.siteId,
      label: 'Keep Me',
    });
    const drop = await sites.tags.createSiteTag({
      siteId: testData.siteId,
      label: 'Drop Me',
    });
    await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { tagId: keep.id },
    });
    await sites.tags.assignTagToSubmission({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      input: { tagId: drop.id },
    });

    const before = await prisma.submission.findUniqueOrThrow({
      where: { id: testData.submissionId },
      select: { date_modified: true },
    });
    const activityBefore = await prisma.activity.count({
      where: {
        submission_id: testData.submissionId,
        activity_type: 'SUBMISSION_TAGS_CHANGE',
      },
    });

    await sites.tags.deleteSiteTag({ siteId: testData.siteId, tagId: drop.id });

    expect(await sites.tags.dbListSiteTags(testData.siteId)).toEqual([keep]);
    expect(await sites.tags.dbListTagsForSubmission(testData.submissionId)).toEqual([keep]);

    const after = await prisma.submission.findUniqueOrThrow({
      where: { id: testData.submissionId },
      select: { date_modified: true },
    });
    expect(after.date_modified).toBe(before.date_modified);

    const activityAfter = await prisma.activity.count({
      where: {
        submission_id: testData.submissionId,
        activity_type: 'SUBMISSION_TAGS_CHANGE',
      },
    });
    expect(activityAfter).toBe(activityBefore);
  });

  test('rejects a tag from another site', async () => {
    const other = await createTestData('ADMIN' as SiteRole);
    const foreign = await sites.tags.createSiteTag({
      siteId: other.siteId,
      label: 'Blog Post',
    });

    await expect(
      sites.tags.deleteSiteTag({ siteId: testData.siteId, tagId: foreign.id }),
    ).rejects.toMatchObject({ status: 404 });

    expect(await sites.tags.dbListSiteTags(other.siteId)).toEqual([foreign]);
  });
});

describe('submission listings', () => {
  let testData: TestData;

  beforeEach(async () => {
    testData = await createTestData('ADMIN' as SiteRole);
    await publishExistingSubmission(testData);
  });

  test('each item carries its submission tags, ordered by label', async () => {
    for (const label of ['Tutorial', 'Blog Post']) {
      await sites.tags.assignTagToSubmission({
        siteId: testData.siteId,
        submissionId: testData.submissionId,
        userId: testData.userId,
        input: { label },
      });
    }

    const listing = await sites.submissions.list(testData.context as never, []);

    expect(listing.items[0].submission_tags).toEqual([
      { name: 'blog-post', label: 'Blog Post' },
      { name: 'tutorial', label: 'Tutorial' },
    ]);
  });

  test('an untagged submission has an empty list', async () => {
    const listing = await sites.submissions.list(testData.context as never, []);

    expect(listing.items[0].submission_tags).toEqual([]);
  });
});

describe('setSubmissionTags', () => {
  let testData: TestData;

  beforeEach(async () => {
    testData = await createTestData('ADMIN' as SiteRole);
  });

  function setTags(labels: string[]) {
    return sites.tags.setSubmissionTags({
      siteId: testData.siteId,
      submissionId: testData.submissionId,
      userId: testData.userId,
      labels,
    });
  }

  async function countTagActivity() {
    const prisma = await getPrismaClient();
    return prisma.activity.count({
      where: { submission_id: testData.submissionId, activity_type: 'SUBMISSION_TAGS_CHANGE' },
    });
  }

  test('assigns an existing catalog tag and creates a missing one', async () => {
    await sites.tags.createSiteTag({ siteId: testData.siteId, label: 'Blog Post' });

    const { tags, changes } = await setTags(['Blog Post', 'Tutorial']);

    expect(tags.map((t) => t.name)).toEqual(['blog-post', 'tutorial']);
    expect(changes).toHaveLength(2);
    expect((await sites.tags.dbListSiteTags(testData.siteId)).map((t) => t.name)).toEqual([
      'blog-post',
      'tutorial',
    ]);
    expect(await countTagActivity()).toBe(2);
  });

  test('replaces the list, matching labels by derived name', async () => {
    await setTags(['Blog Post', 'Tutorial']);

    const { tags, changes } = await setTags(['tutorial']);

    expect(tags).toMatchObject([{ name: 'tutorial', label: 'Tutorial' }]);
    expect(changes).toMatchObject([{ action: 'removed', tag: { name: 'blog-post' } }]);
  });

  test('two labels with the same derived name assign one tag', async () => {
    const { tags, changes } = await setTags(['Tutorial', 'tutorial']);

    expect(tags).toMatchObject([{ name: 'tutorial', label: 'Tutorial' }]);
    expect(changes).toHaveLength(1);
  });

  test('an empty list removes every tag', async () => {
    await setTags(['Blog Post', 'Tutorial']);

    const { tags } = await setTags([]);

    expect(tags).toEqual([]);
  });

  test('the same list again changes nothing and writes no activity', async () => {
    await setTags(['Blog Post']);

    const { changes } = await setTags(['Blog Post']);

    expect(changes).toEqual([]);
    expect(await countTagActivity()).toBe(1);
  });

  test('each change is one activity naming the tag and the action', async () => {
    await setTags(['Blog Post']);

    await setTags(['Tutorial']);

    const prisma = await getPrismaClient();
    const activities = await prisma.activity.findMany({
      where: { submission_id: testData.submissionId, activity_type: 'SUBMISSION_TAGS_CHANGE' },
      select: { data: true },
    });
    expect(activities.map((a) => a.data)).toEqual(
      expect.arrayContaining([
        { action: 'added', tag: expect.objectContaining({ name: 'blog-post' }) },
        { action: 'added', tag: expect.objectContaining({ name: 'tutorial' }) },
        { action: 'removed', tag: expect.objectContaining({ name: 'blog-post' }) },
      ]),
    );
    expect(activities).toHaveLength(3);
  });

  test('two concurrent runs with the same new label assign it once', async () => {
    await Promise.all([setTags(['Tutorial']), setTags(['Tutorial'])]);

    const assigned = await sites.tags.dbListTagsForSubmission(testData.submissionId);
    expect(assigned.map((t) => t.name)).toEqual(['tutorial']);
    expect(await countTagActivity()).toBe(1);
  });

  test('two concurrent runs dropping the same tag write one removal', async () => {
    await setTags(['Blog Post', 'Tutorial']);

    await Promise.all([setTags(['Tutorial']), setTags(['Tutorial'])]);

    const assigned = await sites.tags.dbListTagsForSubmission(testData.submissionId);
    expect(assigned.map((t) => t.name)).toEqual(['tutorial']);
    expect(await countTagActivity()).toBe(3);
  });

  test('the same list again leaves the submission date_modified as it was', async () => {
    await setTags(['Blog Post']);
    const prisma = await getPrismaClient();
    const read = () =>
      prisma.submission.findUniqueOrThrow({
        where: { id: testData.submissionId },
        select: { date_modified: true },
      });
    const before = await read();

    await setTags(['Blog Post']);

    expect(await read()).toEqual(before);
  });

  test('an invalid label rejects before any tag changes', async () => {
    await setTags(['Blog Post']);

    await expect(setTags(['Tutorial', 'ab'])).rejects.toMatchObject({
      status: 400,
      statusText: 'tag "ab" is too short: a tag needs at least 3 letters or digits',
    });

    const assigned = await sites.tags.dbListTagsForSubmission(testData.submissionId);
    expect(assigned.map((t) => t.name)).toEqual(['blog-post']);
  });
});

async function publishExistingSubmission(testData: TestData, svTags: string[] = []): Promise<void> {
  const prisma = await getPrismaClient();
  const now = new Date().toISOString();
  await prisma.submissionVersion.create({
    data: {
      id: uuidv7(),
      date_created: now,
      date_modified: now,
      date_published: now,
      status: 'PUBLISHED',
      tags: svTags,
      submission: { connect: { id: testData.submissionId } },
      work_version: { connect: { id: testData.workVersionId } },
      submitted_by: { connect: { id: testData.userId } },
    },
  });
  await prisma.submission.update({
    where: { id: testData.submissionId },
    data: { date_published: now },
  });
}
