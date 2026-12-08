// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { LIVE_DOI_BLOCKS_UNPUBLISH_SHORT, SIMPLE_PUBLIC_WORKFLOW } from '@curvenote/scms-core';
import * as timelineUtils from './SubmissionVersionTimeline.utils.js';
import { sortEntriesNewestFirst, type TimelineEntry } from './SubmissionVersionTimeline.js';
import type { SubmissionDetailActivity, SubmissionDetailVersion } from './types.js';

function version(id: string, workVersionId: string): SubmissionDetailVersion {
  return {
    id,
    date_created: '2026-06-20T00:00:00.000Z',
    status: 'IN_REVIEW',
    submitted_by: { id: 'user-1', name: 'Ada Lovelace' },
    site_work: {
      id: `work-${id}`,
      version_id: workVersionId,
      title: `Version ${id}`,
      authors: [],
      links: {},
    },
    links: {},
  };
}

function activity(
  id: string,
  options: Pick<SubmissionDetailActivity, 'submission_version' | 'work_version'> = {},
): SubmissionDetailActivity {
  return {
    id,
    date_created: `2026-06-20T00:00:0${id.slice(-1)}.000Z`,
    activity_by: { name: 'Grace Hopper' },
    activity_type: 'SUBMISSION_VERSION_STATUS_CHANGE',
    ...options,
  };
}

describe('groupSubmissionActivitiesByVersion', () => {
  it('groups activities by known submission version id', () => {
    const result = timelineUtils.groupSubmissionActivitiesByVersion(
      [activity('activity-1', { submission_version: { id: 'version-a', date_created: '' } })],
      [version('version-a', 'work-version-a')],
    );

    expect(result.grouped.get('version-a')?.map((item) => item.id)).toEqual(['activity-1']);
    expect(result.submissionLevel).toEqual([]);
  });

  it('falls back to work version id when direct submission version id is unknown', () => {
    const result = timelineUtils.groupSubmissionActivitiesByVersion(
      [
        activity('activity-2', {
          submission_version: { id: 'version-stale', date_created: '' },
          work_version: { id: 'work-version-a', date_created: '' },
        }),
      ],
      [version('version-a', 'work-version-a')],
    );

    expect(result.grouped.get('version-a')?.map((item) => item.id)).toEqual(['activity-2']);
    expect(result.submissionLevel).toEqual([]);
  });

  it('keeps orphan activities in the submission-level bucket', () => {
    const result = timelineUtils.groupSubmissionActivitiesByVersion(
      [
        activity('activity-3', {
          submission_version: { id: 'version-stale', date_created: '' },
          work_version: { id: 'work-version-stale', date_created: '' },
        }),
      ],
      [version('version-a', 'work-version-a')],
    );

    expect(result.grouped.size).toBe(0);
    expect(result.submissionLevel.map((item) => item.id)).toEqual(['activity-3']);
  });
});

describe('getSubmissionTimelineSections', () => {
  it('interleaves submission-level activity sections with version sections by date', () => {
    const olderSubmissionActivity = {
      ...activity('activity-1'),
      date_created: '2026-06-20T00:00:01.000Z',
    };
    const newerVersion = {
      ...version('version-a', 'work-version-a'),
      date_created: '2026-06-20T00:00:03.000Z',
    };

    expect(
      timelineUtils
        .getSubmissionTimelineSections([newerVersion], [olderSubmissionActivity])
        .map((section) => section.key),
    ).toEqual(['version-version-a', 'submission-activity-activity-1']);
  });
});

describe('getSubmissionVersionBadgeTags', () => {
  it('returns only persisted version tags and never derives a vN badge', () => {
    expect(
      timelineUtils.getSubmissionVersionBadgeTags(version('version-a', 'work-version-a')),
    ).toEqual([]);
    expect(
      timelineUtils.getSubmissionVersionBadgeTags({
        ...version('version-b', 'work-version-b'),
        tags: ['v1', 'accepted'],
      }),
    ).toEqual(['v1', 'accepted']);
  });
});

describe('sortEntriesNewestFirst', () => {
  function entry(kind: TimelineEntry['kind'], key: string, date: string): TimelineEntry {
    return { kind, key, date } as TimelineEntry;
  }

  it('uses a symmetric kind tie-break for entries with identical timestamps', () => {
    const date = '2026-06-20T00:00:00.000Z';

    expect(
      sortEntriesNewestFirst([
        entry('activity', 'activity-1', date),
        entry('activity', 'activity-2', date),
      ]).map((item) => item.key),
    ).toEqual(['activity-1', 'activity-2']);

    expect(
      sortEntriesNewestFirst([
        entry('activity', 'activity-1', date),
        entry('check-service-run', 'check-run-1', date),
        entry('version', 'version-1', date),
      ]).map((item) => item.kind),
    ).toEqual(['version', 'check-service-run', 'activity']);
  });
});

describe('transitionBlockedReason', () => {
  const unpublish = SIMPLE_PUBLIC_WORKFLOW.transitions.find((t) => t.name === 'unpublish')!;
  const retract = SIMPLE_PUBLIC_WORKFLOW.transitions.find((t) => t.name === 'retract')!;
  const publish = SIMPLE_PUBLIC_WORKFLOW.transitions.find(
    (t) => t.sourceStateName === 'PENDING' && t.targetStateName === 'PUBLISHED',
  )!;

  it('blocks unpublish and retract on a published version while the DOI is locked', () => {
    const reason = timelineUtils.transitionBlockedReason(SIMPLE_PUBLIC_WORKFLOW, 'PUBLISHED', true);

    expect(reason(unpublish)).toBe(LIVE_DOI_BLOCKS_UNPUBLISH_SHORT);
    expect(reason(retract)).toBe(LIVE_DOI_BLOCKS_UNPUBLISH_SHORT);
  });

  it('blocks nothing when the DOI is not locked', () => {
    const reason = timelineUtils.transitionBlockedReason(
      SIMPLE_PUBLIC_WORKFLOW,
      'PUBLISHED',
      false,
    );

    expect(reason(unpublish)).toBeUndefined();
  });

  it('never blocks publishing', () => {
    const reason = timelineUtils.transitionBlockedReason(SIMPLE_PUBLIC_WORKFLOW, 'PENDING', true);

    expect(reason(publish)).toBeUndefined();
  });
});

describe('statusChangeConfirmation', () => {
  it("uses the transition's own wording when no DOI is at stake", () => {
    expect(
      timelineUtils.statusChangeConfirmation(SIMPLE_PUBLIC_WORKFLOW, 'PENDING', 'PUBLISHED', null),
    ).toEqual({
      action: 'Publish',
      title: 'Publish this version?',
      confirmation: 'Are you sure you want to publish this submission?',
      breaksDoi: null,
      asks: [],
    });
  });

  it('names the live DOI when unpublishing breaks it', () => {
    expect(
      timelineUtils.statusChangeConfirmation(
        SIMPLE_PUBLIC_WORKFLOW,
        'PUBLISHED',
        'UNPUBLISHED',
        '10.62329/abc12',
      ),
    ).toMatchObject({ action: 'Unpublish', breaksDoi: '10.62329/abc12' });
  });

  it('names the live DOI when retracting breaks it', () => {
    expect(
      timelineUtils.statusChangeConfirmation(
        SIMPLE_PUBLIC_WORKFLOW,
        'PUBLISHED',
        'RETRACTED',
        '10.62329/abc12',
      ),
    ).toMatchObject({ action: 'Retract', breaksDoi: '10.62329/abc12' });
  });

  it('leaves the DOI out of changes that keep the version online', () => {
    expect(
      timelineUtils.statusChangeConfirmation(
        SIMPLE_PUBLIC_WORKFLOW,
        'PENDING',
        'PUBLISHED',
        '10.62329/abc12',
      ).breaksDoi,
    ).toBeNull();
  });

  it('falls back to the state names for a transition without labels', () => {
    const workflow = {
      ...SIMPLE_PUBLIC_WORKFLOW,
      transitions: SIMPLE_PUBLIC_WORKFLOW.transitions.map((t) => ({ ...t, labels: {} })),
    };

    expect(timelineUtils.statusChangeConfirmation(workflow, 'PENDING', 'PUBLISHED', null)).toEqual({
      action: 'Change status',
      title: 'Change status this version?',
      confirmation: 'Change the status from "PENDING" to "PUBLISHED"?',
      breaksDoi: null,
      asks: [],
    });
  });

  it("uses the transition's own title when it has one", () => {
    const workflow = {
      ...SIMPLE_PUBLIC_WORKFLOW,
      transitions: SIMPLE_PUBLIC_WORKFLOW.transitions.map((t) => ({
        ...t,
        labels: { ...t.labels, title: 'Go live?' },
      })),
    };

    expect(
      timelineUtils.statusChangeConfirmation(workflow, 'PENDING', 'PUBLISHED', null).title,
    ).toBe('Go live?');
  });

  it('asks for the notes the transition declares', () => {
    const workflow = {
      ...SIMPLE_PUBLIC_WORKFLOW,
      transitions: SIMPLE_PUBLIC_WORKFLOW.transitions.map((t) => ({
        ...t,
        options: { ...t.options, asks: 'notes' },
      })),
    };

    expect(
      timelineUtils.statusChangeConfirmation(workflow, 'PENDING', 'PUBLISHED', null).asks,
    ).toEqual([{ name: 'notes', label: 'Notes for the author', multiline: true }]);
  });
});

describe('takeDownHelpDescription', () => {
  it('names the DOI and still says the request carries the sender', () => {
    const description = timelineUtils.takeDownHelpDescription('10.62329/abc12');

    expect(description).toContain('the DOI 10.62329/abc12');
    expect(description).toContain('your name and email address');
  });

  it('explains the lock without a DOI for a viewer who cannot see it', () => {
    const description = timelineUtils.takeDownHelpDescription(null);

    expect(description).toContain('This submission has a DOI.');
    expect(description).not.toContain('null');
    expect(description).toContain('your name and email address');
  });
});
