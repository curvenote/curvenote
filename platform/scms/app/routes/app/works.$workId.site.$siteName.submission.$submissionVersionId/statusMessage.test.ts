/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { SIMPLE_PUBLIC_WORKFLOW } from '@curvenote/scms-core';
import type { Workflow } from '@curvenote/scms-core';
import { getSubmissionStatusMessage } from './statusMessage';

const siteTitle = 'Neuro Letters';

function message(status: string, workflow: Workflow = SIMPLE_PUBLIC_WORKFLOW) {
  return getSubmissionStatusMessage({ workflow, status, siteTitle });
}

describe('getSubmissionStatusMessage', () => {
  it('tells the author the editors have it while it waits in their inbox', () => {
    expect(message('PENDING')).toBe('Neuro Letters editors are reviewing this submission.');
  });

  it('says where it is published', () => {
    expect(message('PUBLISHED')).toBe('This version is published on Neuro Letters.');
  });

  it('names a closing status by its label', () => {
    expect(message('REJECTED')).toBe('Neuro Letters closed this version as rejected.');
  });

  it('uses the workflow message for authors when the state has one', () => {
    const workflow: Workflow = {
      ...SIMPLE_PUBLIC_WORKFLOW,
      states: {
        ...SIMPLE_PUBLIC_WORKFLOW.states,
        PENDING: {
          ...SIMPLE_PUBLIC_WORKFLOW.states.PENDING,
          messages: { user: 'Your deposit is being prepared.' },
        },
      },
    };
    expect(message('PENDING', workflow)).toBe('Your deposit is being prepared.');
  });

  it('falls back to the status label for any other state', () => {
    expect(message('UNPUBLISHED')).toBe('This version is unpublished on Neuro Letters.');
  });
});
