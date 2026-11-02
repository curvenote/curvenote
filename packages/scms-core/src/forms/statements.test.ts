// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { StatementsStepConfig } from './schema.js';
import {
  checkStatements,
  isStatementAccepted,
  postedStatements,
  statementField,
} from './statements.js';

const step: StatementsStepConfig = {
  type: 'statements',
  title: 'Policies',
  statements: [
    { id: 'authors-approved', text: 'Every author approved this submission.' },
    { id: 'not-published', text: 'This manuscript has not been published by a journal.' },
  ],
};

const authorsApproved = { 'authors-approved': 'Every author approved this submission.' };

const notPublished = {
  'not-published': 'This manuscript has not been published by a journal.',
};

describe('postedStatements', () => {
  it("reads the step's ticked statements and ignores any other", () => {
    const form = new FormData();
    form.set(statementField('not-published'), 'on');
    form.set(statementField('data-shared'), 'on');
    expect(postedStatements(step, form)).toEqual(['not-published']);
  });
});

describe('isStatementAccepted', () => {
  const [approved, published] = step.statements;

  it('reads a statement as accepted while its text is the one the author accepted', () => {
    expect(isStatementAccepted(approved, authorsApproved)).toBe(true);
    expect(isStatementAccepted(published, authorsApproved)).toBe(false);
  });

  it('asks again for a statement whose text changed since the author accepted it', () => {
    expect(isStatementAccepted(approved, { 'authors-approved': 'Every author approved it.' })).toBe(
      false,
    );
  });
});

describe('checkStatements', () => {
  it('saves each ticked statement with the text the author accepted', () => {
    const posted = ['authors-approved', 'not-published'];
    expect(checkStatements(step, posted, { complete: true })).toEqual({
      ok: true,
      entries: { ...authorsApproved, ...notPublished },
    });
  });

  it('asks for every statement before moving on', () => {
    expect(checkStatements(step, ['authors-approved'], { complete: true })).toEqual({
      ok: false,
      message: 'Accept every statement to continue',
    });
  });

  it('keeps what is ticked when the author finishes later', () => {
    expect(checkStatements(step, ['authors-approved'], { complete: false })).toEqual({
      ok: true,
      entries: authorsApproved,
    });
  });
});
