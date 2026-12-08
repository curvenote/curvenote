/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { CLOSED_REVIEW_WORKFLOW, SIMPLE_PUBLIC_WORKFLOW } from '@curvenote/scms-core';
import type { Workflow, WorkflowState } from '@curvenote/scms-core';
import type { SubmissionActivity } from './submissionTimelineSections';
import type { StatusChange } from './statusTrackerStops';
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

  describe('a state off the published path', () => {
    const workflowWith = (tags: string[]) => ({
      ...SIMPLE_PUBLIC_WORKFLOW,
      states: {
        ...SIMPLE_PUBLIC_WORKFLOW.states,
        CHANGES: {
          ...SIMPLE_PUBLIC_WORKFLOW.states.PENDING,
          name: 'CHANGES',
          label: 'Changes',
          tags,
        },
      },
      transitions: [
        ...SIMPLE_PUBLIC_WORKFLOW.transitions,
        {
          ...SIMPLE_PUBLIC_WORKFLOW.transitions[0],
          sourceStateName: 'PENDING',
          targetStateName: 'CHANGES',
        },
      ],
    });

    it('is a warning stop when its state is tagged warning', () => {
      const stops = getStatusTrackerStops({
        workflow: workflowWith(['ok', 'warning']),
        status: 'CHANGES',
        submittedAt,
        statusChanges: [],
      });

      expect(summary(stops)).toEqual(['Submitted:done', 'Pending:done', 'Changes:warning']);
    });

    it('stays current when its state has no warning tag', () => {
      const stops = getStatusTrackerStops({
        workflow: workflowWith(['ok']),
        status: 'CHANGES',
        submittedAt,
        statusChanges: [],
      });

      expect(summary(stops)).toEqual(['Submitted:done', 'Pending:done', 'Changes:current']);
    });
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

describe('a workflow that declares its stops', () => {
  const state = (name: string, label: string, tags: string[] = ['ok']): WorkflowState => ({
    name,
    label,
    tags,
    authorOnly: false,
    inbox: true,
    visible: false,
    published: false,
  });
  const states = {
    SENDING: state('SENDING', 'Sending'),
    NOT_SENT: state('NOT_SENT', 'Not sent', ['error']),
    RECEIVED: state('RECEIVED', 'Received by the partner'),
    RECEIVE_FAILED: state('RECEIVE_FAILED', 'Files not received', ['error']),
    SCREENING: state('SCREENING', 'In screening'),
    ACCEPTED: state('ACCEPTED', 'Accepted'),
    CHANGES: state('CHANGES', 'Changes requested', ['ok', 'warning']),
    POSTED: { ...state('POSTED', 'Posted', ['ok', 'end']), published: true },
    REJECTED: state('REJECTED', 'Rejected', ['error', 'end']),
    WITHDRAWN: state('WITHDRAWN', 'Withdrawn', ['error', 'end']),
    DRAFT: { ...state('DRAFT', 'Draft', []), authorOnly: true },
  };
  const stopsWorkflow: Workflow = {
    version: 1,
    name: 'STOPS',
    label: 'Stops',
    initialState: 'SENDING',
    stops: [
      {
        label: 'Submitted',
        states: { SENDING: '', NOT_SENT: 'Not sent', RECEIVE_FAILED: 'Files not received' },
      },
      {
        label: 'Screening',
        states: {
          RECEIVED: 'Received',
          SCREENING: 'In progress',
          ACCEPTED: 'Accepted',
          CHANGES: 'Changes requested',
          REJECTED: 'Rejected',
          WITHDRAWN: 'Withdrawn',
        },
      },
      { label: 'Posted', states: { POSTED: '' } },
    ],
    states,
    transitions: Object.keys(states).map((name) => ({
      ...SIMPLE_PUBLIC_WORKFLOW.transitions[0],
      name,
      sourceStateName: null,
      targetStateName: name,
    })),
  };
  const receivedAt = '2026-11-20T09:00:00.000Z';
  const screeningAt = '2026-11-21T09:00:00.000Z';
  const latestAt = '2026-11-25T09:00:00.000Z';
  const stopsAt = (status: string, statusChanges: StatusChange[]) =>
    getStatusTrackerStops({ workflow: stopsWorkflow, status, submittedAt, statusChanges });
  const detail = (stops: ReturnType<typeof getStatusTrackerStops>) =>
    stops.map((stop) => `${stop.label}:${stop.state}:${stop.subStatus ?? ''}`);
  const screened = (status: string): StatusChange[] => [
    { status: 'SENDING', date: submittedAt },
    { status: 'RECEIVED', date: receivedAt },
    { status: 'SCREENING', date: screeningAt },
    { status, date: latestAt },
  ];

  it('shows a version just sent as Submitted now, with Screening and Posted still to come', () => {
    const stops = stopsAt('SENDING', [{ status: 'SENDING', date: submittedAt }]);

    expect(detail(stops)).toEqual([
      'Submitted:current:',
      'Screening:upcoming:',
      'Posted:upcoming:',
    ]);
    expect(stops[0].date).toBe(submittedAt);
    expect(stops[1].date).toBeUndefined();
  });

  it('moves to Screening, received, once the partner confirms it has the files', () => {
    const stops = stopsAt('RECEIVED', [
      { status: 'SENDING', date: submittedAt },
      { status: 'RECEIVED', date: receivedAt },
    ]);

    expect(detail(stops)).toEqual([
      'Submitted:done:',
      'Screening:current:Received',
      'Posted:upcoming:',
    ]);
    expect(stops.map((stop) => stop.date)).toEqual([submittedAt, receivedAt, undefined]);
  });

  it('dates the Screening stop from when its current state started', () => {
    const stops = stopsAt('SCREENING', screened('SCREENING').slice(0, 3));

    expect(detail(stops)).toEqual([
      'Submitted:done:',
      'Screening:current:In progress',
      'Posted:upcoming:',
    ]);
    expect(stops[1].date).toBe(screeningAt);
  });

  it('keeps an accepted version in Screening until it is posted', () => {
    const stops = stopsAt('ACCEPTED', screened('ACCEPTED'));

    expect(detail(stops)).toEqual([
      'Submitted:done:',
      'Screening:current:Accepted',
      'Posted:upcoming:',
    ]);
    expect(stops[1].date).toBe(latestAt);
  });

  it('pauses Screening in amber when changes are requested', () => {
    const stops = stopsAt('CHANGES', screened('CHANGES'));

    expect(detail(stops)).toEqual([
      'Submitted:done:',
      'Screening:paused:Changes requested',
      'Posted:upcoming:',
    ]);
    expect(stops[1].date).toBe(latestAt);
  });

  it.each([
    ['REJECTED', 'Rejected'],
    ['WITHDRAWN', 'Withdrawn'],
  ])('ends a %s version on a red Screening stop, with no Posted stop', (status, subStatus) => {
    const stops = stopsAt(status, screened(status));

    expect(detail(stops)).toEqual(['Submitted:done:', `Screening:error:${subStatus}`]);
    expect(stops[1].date).toBe(latestAt);
  });

  it('marks every stop done once posted, each dated from when the version reached it', () => {
    const stops = stopsAt('POSTED', screened('POSTED'));

    expect(detail(stops)).toEqual(['Submitted:done:', 'Screening:done:', 'Posted:done:']);
    expect(stops.map((stop) => stop.date)).toEqual([submittedAt, receivedAt, latestAt]);
  });

  it.each([
    ['NOT_SENT', 'Not sent'],
    ['RECEIVE_FAILED', 'Files not received'],
  ])('shows a %s version as a red Submitted stop and nothing after it', (status, subStatus) => {
    const stops = stopsAt(status, [
      { status: 'SENDING', date: submittedAt },
      { status, date: latestAt },
    ]);

    expect(detail(stops)).toEqual([`Submitted:error:${subStatus}`]);
    expect(stops[0].date).toBe(latestAt);
  });

  it('dates Submitted from the submission after a failed send that recovered', () => {
    const stops = stopsAt('RECEIVED', [
      { status: 'NOT_SENT', date: screeningAt },
      { status: 'RECEIVED', date: latestAt },
    ]);

    expect(detail(stops)[0]).toBe('Submitted:done:');
    expect(stops[0].date).toBe(submittedAt);
  });

  it('falls back to the transitions for a state no stop holds', () => {
    const stops = stopsAt('DRAFT', []);

    expect(detail(stops)).toEqual(['Submitted:done:', 'Draft:current:']);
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
