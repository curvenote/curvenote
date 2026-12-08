/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Workflow } from '@curvenote/scms-core';
import { SubmissionTimeline } from './SubmissionTimeline';

const workflow = {
  version: 1,
  name: 'TEST_SITE_WORKFLOW',
  label: 'Test site',
  states: {
    CHANGES_REQUESTED: {
      name: 'CHANGES_REQUESTED',
      label: 'Changes requested',
      tags: [],
      authorOnly: false,
      inbox: false,
      visible: true,
      published: false,
    },
  },
  transitions: [],
  initialState: 'CHANGES_REQUESTED',
} satisfies Workflow;

function render(data: unknown) {
  const date = '2026-11-24T10:00:00.000Z';
  return renderToStaticMarkup(
    <SubmissionTimeline
      submissionVersions={[
        { id: 'sv_1', status: 'CHANGES_REQUESTED', date_created: date, work_version_id: 'wv_1' },
      ]}
      activities={[
        {
          id: 'act_1',
          date_created: date,
          date_modified: date,
          activity_type: 'SUBMISSION_VERSION_STATUS_CHANGE',
          status: 'CHANGES_REQUESTED',
          submission_version_id: 'sv_1',
          work_version_id: null,
          activity_by: null,
          data,
        },
      ]}
      checkRunsByWorkVersionId={{}}
      checkServices={[]}
      workflow={workflow}
      siteTitle="test-site"
      submissionVersionNumberById={{ sv_1: 1 }}
      workVersionNumberById={{ wv_1: 1 }}
      workBasePath="/app/works/w_1"
    />,
  );
}

describe('SubmissionTimeline', () => {
  it('shows the note under the status line', () => {
    const html = render({ note: 'Add the ethics statement' });
    const status = html.indexOf('Status changed to Changes requested');
    expect(status).toBeGreaterThan(-1);
    expect(html.indexOf('Add the ethics statement')).toBeGreaterThan(status);
  });
});
