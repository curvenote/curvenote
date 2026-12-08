// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { askedFields, missingAskedText } from './askedText.js';
import type { WorkflowTransition } from './types.js';

function transitionAsking(asks?: string): WorkflowTransition {
  return {
    version: 1,
    name: 'request_changes',
    sourceStateName: 'IN_SCREENING',
    targetStateName: 'CHANGES_REQUESTED',
    labels: {},
    userTriggered: true,
    help: '',
    requiredScopes: [],
    requiresJob: true,
    ...(asks ? { options: { asks } } : {}),
  };
}

describe('askedFields', () => {
  it('asks for notes for the author', () => {
    expect(askedFields(transitionAsking('notes'))).toEqual([
      { name: 'notes', label: 'Notes for the author', multiline: true },
    ]);
  });

  it('asks for a reason', () => {
    expect(askedFields(transitionAsking('reason'))).toEqual([
      { name: 'reason', label: 'Reason', multiline: true },
    ]);
  });

  it('asks for a DOI and a link when posted', () => {
    expect(askedFields(transitionAsking('posted'))).toEqual([
      { name: 'doi', label: 'DOI', multiline: false },
      { name: 'url', label: 'Link', multiline: false },
    ]);
  });

  it('asks for nothing when the transition declares no asks, or one it does not know', () => {
    expect(askedFields(transitionAsking())).toEqual([]);
    expect(askedFields(transitionAsking('toString'))).toEqual([]);
    expect(askedFields(undefined)).toEqual([]);
  });
});

describe('missingAskedText', () => {
  const posted = askedFields(transitionAsking('posted'));

  it('names each asked field left empty or blank', () => {
    expect(missingAskedText(posted, { doi: '10.1101/2026.11.24', url: '  ' })).toEqual(['Link']);
  });

  it('names nothing once every asked field has text', () => {
    const values = { doi: '10.1101/2026.11.24', url: 'https://example.org/x' };
    expect(missingAskedText(posted, values)).toEqual([]);
  });
});
