/**
 * The scoped machine token types and the table from an authorization detail's action to
 * the scope it grants.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { ACTION_SCOPES, TOKEN_TYPES } from './tokens.js';
import { job, machine } from '../scopes.js';

describe('machine token types', () => {
  it('each token type has its own typ', () => {
    expect(TOKEN_TYPES).toEqual({
      queue: 'scms-queue+jwt',
      job: 'scms-job+jwt',
      cron: 'scms-cron+jwt',
    });
  });

  it('ACTION_SCOPES maps each detail action to one scope', () => {
    expect(ACTION_SCOPES).toEqual({
      job: { read: job.read, update: job.update },
      work_version: {
        'files:write': machine.workVersionFilesWrite,
        'contains:write': machine.workVersionContainsWrite,
      },
      upload: { stage: machine.uploadsStage, commit: machine.uploadsCommit },
      submission: { 'status:write': machine.submissionStatusWrite },
      check_run: { 'pdf-stored:write': machine.checkRunPdfStoredWrite },
      endpoint: { invoke: machine.endpointsInvoke },
    });
  });

  it('only job details grant a scope a user can also hold', () => {
    const scopesOf = (type: keyof typeof ACTION_SCOPES) => Object.values(ACTION_SCOPES[type]);
    for (const type of Object.keys(ACTION_SCOPES) as (keyof typeof ACTION_SCOPES)[]) {
      if (type === 'job') continue;
      expect(scopesOf(type).every((scope) => scope.startsWith('machine:'))).toBe(true);
    }
  });
});
