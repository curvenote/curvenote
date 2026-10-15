/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { CLOSED_REVIEW_WORKFLOW, SIMPLE_PUBLIC_WORKFLOW } from '@curvenote/scms-core';
import type { SubmissionActivity } from './submissionTimelineSections';
import { getStatusChanges, getStatusTrackerStops } from './statusTrackerStops';

const submittedAt = '2026-10-07T20:12:00.000Z';

function summary(stops: ReturnType<typeof getStatusTrackerStops>) {
  return stops.map((stop) => `${stop.label}:${stop.state}`);
}

describe('getStatusTrackerStops', () => {
  it('shows a pending SIMPLE submission as submitted, pending now, published next', () => {
    const stops = getStatusTrackerStops({
      workflow: SIMPLE_PUBLIC_WORKFLOW,
      status: 'PENDING',
      submittedAt,
      statusChanges: [],
    });

    expect(summary(stops)).toEqual(['Submitted:done', 'Pending:current', 'Published:upcoming']);
    expect(stops[1].date).toBe(submittedAt);
    expect(stops[2].date).toBeUndefined();
  });

  it('marks every stop done once the version is published', () => {
    const stops = getStatusTrackerStops({
      workflow: SIMPLE_PUBLIC_WORKFLOW,
      status: 'PUBLISHED',
      submittedAt,
      statusChanges: [{ status: 'PUBLISHED', date: '2026-10-09T10:00:00.000Z' }],
    });

    expect(summary(stops)).toEqual(['Submitted:done', 'Pending:done', 'Published:done']);
    expect(stops[2].date).toBe('2026-10-09T10:00:00.000Z');
  });

  it('ends a rejected version on an error stop with nothing after it', () => {
    const stops = getStatusTrackerStops({
      workflow: SIMPLE_PUBLIC_WORKFLOW,
      status: 'REJECTED',
      submittedAt,
      statusChanges: [{ status: 'REJECTED', date: '2026-10-08T09:30:00.000Z' }],
    });

    expect(summary(stops)).toEqual(['Submitted:done', 'Pending:done', 'Rejected:error']);
  });

  it('keeps the published path behind an unpublished version', () => {
    const stops = getStatusTrackerStops({
      workflow: SIMPLE_PUBLIC_WORKFLOW,
      status: 'UNPUBLISHED',
      submittedAt,
      statusChanges: [],
    });

    expect(summary(stops)).toEqual([
      'Submitted:done',
      'Pending:done',
      'Published:done',
      'Unpublished:current',
    ]);
  });

  it('follows a review workflow through its review state', () => {
    const stops = getStatusTrackerStops({
      workflow: CLOSED_REVIEW_WORKFLOW,
      status: 'IN_REVIEW',
      submittedAt,
      statusChanges: [{ status: 'IN_REVIEW', date: '2026-10-08T09:30:00.000Z' }],
    });

    expect(summary(stops)).toEqual([
      'Submitted:done',
      'Pending:done',
      'In Review:current',
      'Published:upcoming',
    ]);
    expect(stops[2].date).toBe('2026-10-08T09:30:00.000Z');
  });

  it('uses the latest change when a status was entered more than once', () => {
    const stops = getStatusTrackerStops({
      workflow: SIMPLE_PUBLIC_WORKFLOW,
      status: 'PENDING',
      submittedAt,
      statusChanges: [
        { status: 'PENDING', date: '2026-10-08T09:00:00.000Z' },
        { status: 'PENDING', date: '2026-10-10T09:00:00.000Z' },
      ],
    });

    expect(stops[1].date).toBe('2026-10-10T09:00:00.000Z');
  });

  it('shows only the submission and the status when no path state leads to it', () => {
    const stops = getStatusTrackerStops({
      workflow: SIMPLE_PUBLIC_WORKFLOW,
      status: 'INCOMPLETE',
      submittedAt,
      statusChanges: [],
    });

    expect(summary(stops)).toEqual(['Submitted:done', 'Incomplete:current']);
  });
});

describe('getStatusChanges', () => {
  const row = (overrides: Partial<SubmissionActivity>): SubmissionActivity => ({
    id: 'act',
    date_created: '2026-08-26T20:39:18.480Z',
    date_modified: '2026-08-26T20:39:18.480Z',
    activity_type: 'NEW_SUBMISSION',
    status: 'PUBLISHED',
    submission_version_id: 'sv_v1',
    work_version_id: null,
    activity_by: null,
    data: null,
    ...overrides,
  });

  it('counts the row that created a version as entering its first status', () => {
    expect(getStatusChanges([row({})], 'sv_v1')).toEqual([
      { status: 'PUBLISHED', date: '2026-08-26T20:39:18.480Z' },
    ]);
  });

  it('ignores a cancelled transition, which repeats the status the version already had', () => {
    const changes = getStatusChanges(
      [
        row({
          activity_type: 'SUBMISSION_VERSION_STATUS_CHANGE',
          status: 'PENDING',
          date_created: '2026-10-09T10:00:00.000Z',
          data: { transition_cancelled: true, job_type: 'PUBLISH' },
        }),
      ],
      'sv_v1',
    );

    expect(changes).toEqual([]);
  });

  it('keeps only rows of the viewed version that name a status', () => {
    const changes = getStatusChanges(
      [
        row({ id: 'other', submission_version_id: 'sv_v2' }),
        row({ id: 'no-status', activity_type: 'SUBMISSION_VERSION_STATUS_CHANGE', status: null }),
        row({
          id: 'change',
          activity_type: 'SUBMISSION_VERSION_STATUS_CHANGE',
          status: 'REJECTED',
          date_created: '2026-10-08T14:42:04.045Z',
        }),
      ],
      'sv_v1',
    );

    expect(changes).toEqual([{ status: 'REJECTED', date: '2026-10-08T14:42:04.045Z' }]);
  });
});
