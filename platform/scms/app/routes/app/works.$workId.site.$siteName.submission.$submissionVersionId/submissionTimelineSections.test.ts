/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { SIMPLE_PUBLIC_WORKFLOW } from '@curvenote/scms-core';
import type { CheckServiceRunRow } from '@curvenote/scms-core';
import type { SubmissionActivity } from './submissionTimelineSections';
import {
  getLatestStatusChange,
  getSubmissionActivityMessage,
  getSubmissionActivityNote,
  getSubmissionTimelineSections,
} from './submissionTimelineSections';

const v1 = { id: 'sv_81c2', date_created: '2026-10-07T20:12:00.000Z', work_version_id: 'wv_v3' };
const v2 = { id: 'sv_92d4', date_created: '2026-10-11T09:00:00.000Z', work_version_id: 'wv_v4' };

function activity(overrides: Partial<SubmissionActivity>): SubmissionActivity {
  return {
    id: 'act',
    date_created: '2026-10-07T20:12:00.000Z',
    date_modified: '2026-10-07T20:12:00.000Z',
    activity_type: 'NEW_SUBMISSION',
    status: 'PENDING',
    submission_version_id: null,
    work_version_id: null,
    activity_by: { display_name: 'María López' },
    data: null,
    ...overrides,
  };
}

function run(id: string, workVersionId: string, date: string): CheckServiceRunRow {
  return {
    id,
    work_version_id: workVersionId,
    kind: 'integrity',
    date_created: date,
    date_modified: date,
    data: null,
    created_by_id: null,
  };
}

describe('getSubmissionTimelineSections', () => {
  it('puts the newest submission version first, each with its own rows newest first', () => {
    const sections = getSubmissionTimelineSections({
      submissionVersions: [v1, v2],
      activities: [
        activity({ id: 'a1', submission_version_id: 'sv_81c2' }),
        activity({
          id: 'a2',
          activity_type: 'SUBMISSION_VERSION_ADDED',
          submission_version_id: 'sv_92d4',
          date_created: '2026-10-11T09:00:00.000Z',
        }),
      ],
      checkRunsByWorkVersionId: {
        wv_v3: [run('r1', 'wv_v3', '2026-10-07T20:10:00.000Z')],
      },
    });

    expect(sections.map((section) => section.submissionVersion.id)).toEqual(['sv_92d4', 'sv_81c2']);
    expect(sections[1].entries.map((entry) => entry.kind)).toEqual([
      'activity',
      'check-service-run',
    ]);
  });

  it('files an activity without a submission version under the version of its work version', () => {
    const [section] = getSubmissionTimelineSections({
      submissionVersions: [v1],
      activities: [activity({ id: 'a1', work_version_id: 'wv_v3' })],
      checkRunsByWorkVersionId: {},
    });

    expect(section.entries).toHaveLength(1);
  });

  it('lists a check run once, under the oldest submission version of its work version', () => {
    const resubmitted = { ...v2, work_version_id: 'wv_v3' };
    const sections = getSubmissionTimelineSections({
      submissionVersions: [resubmitted, v1],
      activities: [activity({ id: 'legacy', work_version_id: 'wv_v3' })],
      checkRunsByWorkVersionId: {
        wv_v3: [run('r1', 'wv_v3', '2026-10-07T20:10:00.000Z')],
      },
    });

    expect(
      sections.map((section) => [
        section.submissionVersion.id,
        section.entries.map((entry) => entry.kind),
      ]),
    ).toEqual([
      ['sv_92d4', []],
      ['sv_81c2', ['activity', 'check-service-run']],
    ]);
  });

  it('drops activities of the submission versions the author cannot see, such as one draft per newer work version', () => {
    const [section] = getSubmissionTimelineSections({
      submissionVersions: [v1],
      activities: [
        activity({
          id: 'draft-v4',
          submission_version_id: 'sv_draft_v4',
          work_version_id: 'wv_v4',
        }),
        activity({
          id: 'draft-v5',
          submission_version_id: 'sv_draft_v5',
          work_version_id: 'wv_v5',
        }),
      ],
      checkRunsByWorkVersionId: {},
    });

    expect(section.entries).toEqual([]);
  });

  it('leaves out a cancelled transition, which only repeats the status the version already had', () => {
    const [section] = getSubmissionTimelineSections({
      submissionVersions: [v1],
      activities: [
        activity({
          id: 'cancelled',
          activity_type: 'SUBMISSION_VERSION_STATUS_CHANGE',
          submission_version_id: 'sv_81c2',
          data: { transition_cancelled: true, job_type: 'PUBLISH' },
        }),
      ],
      checkRunsByWorkVersionId: {},
    });

    expect(section.entries).toEqual([]);
  });

  it('leaves out failed check runs that a retry replaced', () => {
    const failed = {
      ...run('r1', 'wv_v3', '2026-10-07T20:00:00.000Z'),
      retried: true,
      successor_id: 'r2',
    };
    const [section] = getSubmissionTimelineSections({
      submissionVersions: [v1],
      activities: [],
      checkRunsByWorkVersionId: {
        wv_v3: [failed, run('r2', 'wv_v3', '2026-10-07T20:05:00.000Z')],
      },
    });

    expect(
      section.entries.map((entry) => (entry.kind === 'check-service-run' ? entry.run.id : null)),
    ).toEqual(['r2']);
  });
});

describe('getSubmissionActivityMessage', () => {
  it('says who submitted to which site', () => {
    expect(
      getSubmissionActivityMessage({
        activity: activity({}),
        workflow: SIMPLE_PUBLIC_WORKFLOW,
        siteTitle: 'Neuro Letters',
      }),
    ).toBe('Submitted to Neuro Letters by María López');
  });

  it('names the new status with its workflow label, without naming the editor who set it', () => {
    expect(
      getSubmissionActivityMessage({
        activity: activity({
          activity_type: 'SUBMISSION_VERSION_STATUS_CHANGE',
          status: 'PUBLISHED',
          activity_by: { display_name: 'Ana Ruiz' },
        }),
        workflow: SIMPLE_PUBLIC_WORKFLOW,
        siteTitle: 'Neuro Letters',
      }),
    ).toBe('Status changed to Published');
  });

  it('still says the status changed when the row does not name the new status', () => {
    expect(
      getSubmissionActivityMessage({
        activity: activity({
          activity_type: 'SUBMISSION_VERSION_STATUS_CHANGE',
          status: null,
          activity_by: { display_name: 'Ana Ruiz' },
        }),
        workflow: SIMPLE_PUBLIC_WORKFLOW,
        siteTitle: 'Neuro Letters',
      }),
    ).toBe('Status changed');
  });
});

describe('getSubmissionActivityNote', () => {
  it('reads the note a status change carries', () => {
    const change = activity({
      activity_type: 'SUBMISSION_VERSION_STATUS_CHANGE',
      status: 'CHANGES_REQUESTED',
      data: { note: 'Add the ethics statement' },
    });
    expect(getSubmissionActivityNote(change)).toBe('Add the ethics statement');
  });

  it('has no note for a status change without one, or for a submission', () => {
    const change = activity({ activity_type: 'SUBMISSION_VERSION_STATUS_CHANGE', data: null });
    const submitted = activity({ data: { note: 'Not a status change' } });
    expect(getSubmissionActivityNote(change)).toBeNull();
    expect(getSubmissionActivityNote(submitted)).toBeNull();
  });
});

describe('getLatestStatusChange', () => {
  const change = (overrides: Partial<SubmissionActivity>) =>
    activity({
      activity_type: 'SUBMISSION_VERSION_STATUS_CHANGE',
      status: 'CHANGES_REQUESTED',
      submission_version_id: v1.id,
      ...overrides,
    });
  const viewing = { submissionVersionId: v1.id, status: 'CHANGES_REQUESTED' };

  it('reads the note of the latest change into the current status of the viewed version', () => {
    const notes = [
      change({ date_created: '2026-11-20T10:00:00.000Z', data: { note: 'Add the funding.' } }),
      change({
        date_created: '2026-11-25T10:00:00.000Z',
        data: { note: 'Add the ethics statement.' },
      }),
      change({
        submission_version_id: v2.id,
        date_created: '2026-11-26T10:00:00.000Z',
        data: { note: 'Another version' },
      }),
    ];
    expect(getLatestStatusChange(notes, viewing)).toEqual({
      note: 'Add the ethics statement.',
      date: '2026-11-25T10:00:00.000Z',
    });
  });

  it('has no note when the latest change into the status has none', () => {
    const notes = [
      change({ date_created: '2026-11-20T10:00:00.000Z', data: { note: 'Add the funding.' } }),
      change({ date_created: '2026-11-25T10:00:00.000Z', data: null }),
    ];
    expect(getLatestStatusChange(notes, viewing)).toEqual({
      note: null,
      date: '2026-11-25T10:00:00.000Z',
    });
  });
});
