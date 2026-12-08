// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import type { Workflow, WorkflowTransition } from '@curvenote/scms-core';
import { transitionMessagesFrom } from './messages.js';

function transition(name: string, options?: WorkflowTransition['options']): WorkflowTransition {
  return {
    version: 1,
    name,
    sourceStateName: null,
    targetStateName: 'DONE',
    labels: {},
    userTriggered: true,
    help: '',
    requiredScopes: [],
    requiresJob: false,
    options,
  };
}

function workflowWith(transitions: WorkflowTransition[]): Workflow {
  return {
    version: 1,
    name: 'TEST_RECV',
    label: 'Test receiver',
    states: {},
    transitions,
    initialState: 'RECEIVED',
  };
}

describe('transitionMessagesFrom', () => {
  test('a transition whose options name a message sends that message', () => {
    const workflow = workflowWith([
      transition('start_screening', { message: 'in_screening' }),
      transition('request_changes', { message: 'changes_requested' }),
    ]);
    expect(transitionMessagesFrom(workflow)).toEqual({
      start_screening: 'in_screening',
      request_changes: 'changes_requested',
    });
  });

  test('a transition without a message, or with one a partner does not know, sends none', () => {
    const workflow = workflowWith([
      transition('process'),
      transition('archive', { message: 'archived' }),
      transition('receive', { message: 'received' }),
      transition('flagged', { message: true }),
    ]);
    expect(transitionMessagesFrom(workflow)).toEqual({
      process: null,
      archive: null,
      receive: null,
      flagged: null,
    });
  });
});
