/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { SIMPLE_PUBLIC_WORKFLOW } from '@curvenote/scms-core';
import type { Workflow } from '@curvenote/scms-core';
import {
  getLaterSubmissionVersion,
  getSubmissionStatusMessage,
  getSubmissionStatusWarning,
} from './statusMessage';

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

describe('getSubmissionStatusWarning', () => {
  const changes = {
    ...SIMPLE_PUBLIC_WORKFLOW.states.PENDING,
    name: 'CHANGES',
    label: 'Changes requested',
    tags: ['ok', 'warning'],
  };
  const workflowWith = (state: Workflow['states'][string]): Workflow => ({
    ...SIMPLE_PUBLIC_WORKFLOW,
    states: { ...SIMPLE_PUBLIC_WORKFLOW.states, CHANGES: state },
  });

  it('has no warning for a state not tagged warning', () => {
    expect(
      getSubmissionStatusWarning({
        workflow: SIMPLE_PUBLIC_WORKFLOW,
        status: 'PENDING',
        siteTitle,
      }),
    ).toBeNull();
  });

  it('heads the warning with the workflow title for authors and says what to do next', () => {
    const workflow = workflowWith({
      ...changes,
      messages: { userTitle: 'The editors asked for changes', user: 'Submit a new version.' },
    });
    expect(getSubmissionStatusWarning({ workflow, status: 'CHANGES', siteTitle })).toEqual({
      title: 'The editors asked for changes',
      label: 'Changes requested',
      nextStepTitle: null,
      message: 'Submit a new version.',
    });
  });

  it('titles the next step with the workflow text for it when there is one', () => {
    const workflow = workflowWith({
      ...changes,
      messages: { userNextStep: 'Send the editors a new version' },
    });
    expect(
      getSubmissionStatusWarning({ workflow, status: 'CHANGES', siteTitle })?.nextStepTitle,
    ).toBe('Send the editors a new version');
  });

  it('heads the warning with the state label when the workflow has no title for it', () => {
    const workflow = workflowWith(changes);
    expect(getSubmissionStatusWarning({ workflow, status: 'CHANGES', siteTitle })?.title).toBe(
      'Changes requested',
    );
  });
});

describe('getLaterSubmissionVersion', () => {
  const v1 = { id: 'sv1', date_created: '2026-11-24T10:00:00.000Z' };
  const v2 = { id: 'sv2', date_created: '2026-11-26T09:00:00.000Z' };
  const v3 = { id: 'sv3', date_created: '2026-11-28T09:00:00.000Z' };

  it('finds the version sent right after the viewed one, newest first as the page lists them', () => {
    expect(getLaterSubmissionVersion([v3, v2, v1], 'sv1')).toBe(v2);
  });

  it('has none for the newest version', () => {
    expect(getLaterSubmissionVersion([v3, v2, v1], 'sv3')).toBeNull();
  });
});
