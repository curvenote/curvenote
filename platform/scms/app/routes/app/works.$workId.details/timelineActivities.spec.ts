// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import {
  groupActivitiesByWorkVersion,
  groupRelationsByWorkVersion,
  isArchiveActivity,
} from './timelineActivities';

const v1 = { id: 'v1', date_created: '2026-01-01T10:00:00.000Z' };
const v2 = { id: 'v2', date_created: '2026-02-01T10:00:00.000Z' };

function activity(
  id: string,
  date: string,
  workVersionId: string | null = null,
  activityType = 'WORK_ARCHIVED',
) {
  return { id, date_created: date, work_version_id: workVersionId, activity_type: activityType };
}

describe('groupActivitiesByWorkVersion', () => {
  it('keeps an activity recorded on a version under that version', () => {
    const created = activity('new-work', '2026-03-01T10:00:00.000Z', 'v1');
    expect(groupActivitiesByWorkVersion([created], [v1, v2])).toEqual({ v1: [created] });
  });

  it('puts a work-level activity under the version that was latest when it happened', () => {
    const archived = activity('archived', '2026-01-15T10:00:00.000Z');
    const unarchived = activity('unarchived', '2026-02-15T10:00:00.000Z');
    expect(groupActivitiesByWorkVersion([archived, unarchived], [v2, v1])).toEqual({
      v1: [archived],
      v2: [unarchived],
    });
  });

  it('puts a work-level activity older than every version under the first version', () => {
    const early = activity('early', '2025-12-01T10:00:00.000Z');
    expect(groupActivitiesByWorkVersion([early], [v2, v1])).toEqual({ v1: [early] });
  });

  it('drops other activities with no version, such as those left by a deleted draft', () => {
    const orphaned = activity(
      'draft-started',
      '2026-02-15T10:00:00.000Z',
      null,
      'DRAFT_WORK_VERSION_STARTED',
    );
    const siteContent = activity(
      'site-content',
      '2026-02-15T10:00:00.000Z',
      null,
      'SITE_CONTENT_UPDATED',
    );
    expect(groupActivitiesByWorkVersion([orphaned, siteContent], [v1, v2])).toEqual({});
  });

  it('drops work-level activities when the work has no versions', () => {
    expect(groupActivitiesByWorkVersion([activity('a', '2026-01-01T10:00:00.000Z')], [])).toEqual(
      {},
    );
  });
});

describe('isArchiveActivity', () => {
  it('is true only for archiving and unarchiving', () => {
    expect(isArchiveActivity({ activity_type: 'WORK_ARCHIVED' })).toBe(true);
    expect(isArchiveActivity({ activity_type: 'WORK_UNARCHIVED' })).toBe(true);
    expect(isArchiveActivity({ activity_type: 'NEW_WORK' })).toBe(false);
  });
});

describe('groupRelationsByWorkVersion', () => {
  function relation(id: string, date: string, workVersionId: string | null) {
    return { id, date_created: date, workVersionId };
  }

  it('puts a relation under the version recorded for this work', () => {
    const review = relation('r', '2026-03-01T10:00:00.000Z', 'v1');
    expect(groupRelationsByWorkVersion([review], [v1, v2])).toEqual({ v1: [review] });
  });

  it('falls back to the version latest when it was made if none was recorded', () => {
    const review = relation('r', '2026-02-15T10:00:00.000Z', null);
    expect(groupRelationsByWorkVersion([review], [v1, v2])).toEqual({ v2: [review] });
  });

  it('falls back the same way when the recorded version is gone', () => {
    const review = relation('r', '2026-01-15T10:00:00.000Z', 'deleted-draft');
    expect(groupRelationsByWorkVersion([review], [v1, v2])).toEqual({ v1: [review] });
  });
});
