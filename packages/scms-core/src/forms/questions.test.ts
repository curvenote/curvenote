// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import {
  answerField,
  checkQuestionAnswers,
  postedQuestionAnswers,
  stoppedQuestion,
} from './questions.js';
import type { QuestionsStepConfig } from './schema.js';

const OUT_OF_SCOPE = 'Test Site only takes biological research.';

const step: QuestionsStepConfig = {
  type: 'questions',
  title: 'About the research',
  questions: [
    {
      id: 'research',
      title: 'How would you describe your research?',
      options: [
        { id: 'lab', label: 'Lab study' },
        { id: 'field', label: 'Field trial' },
        { id: 'review', label: 'Review' },
        { id: 'epidemiology', label: 'Epidemiological research', stop: OUT_OF_SCOPE },
      ],
    },
    {
      id: 'article-type',
      title: 'What type of article is it?',
      options: [
        { id: 'article', label: 'Article' },
        { id: 'note', label: 'Note' },
      ],
    },
  ],
};

describe('postedQuestionAnswers', () => {
  it("reads each question's answer and leaves out the unanswered ones", () => {
    const form = new FormData();
    form.set(answerField('research'), 'field');
    form.set(answerField('article-type'), '');
    expect(postedQuestionAnswers(step, form)).toEqual({ research: 'field' });
  });

  it('ignores answers to questions the step does not ask', () => {
    const form = new FormData();
    form.set(answerField('funding'), 'public');
    expect(postedQuestionAnswers(step, form)).toEqual({});
  });
});

describe('stoppedQuestion', () => {
  it('finds the question whose answer stops the form', () => {
    const answers = { research: 'epidemiology', 'article-type': 'article' };
    expect(stoppedQuestion(step, answers)?.id).toBe('research');
  });

  it('finds none while every answer is one the venue takes, or unanswered', () => {
    expect(stoppedQuestion(step, { research: 'field' })).toBeUndefined();
    expect(stoppedQuestion(step, {})).toBeUndefined();
  });
});

describe('checkQuestionAnswers', () => {
  const bothAnswered = { research: 'field', 'article-type': 'article' };
  const typeUnanswered = { research: 'field' };

  it('accepts every question answered', () => {
    expect(checkQuestionAnswers(step, bothAnswered, { complete: true })).toEqual({
      ok: true,
      entries: { research: 'field', 'article-type': 'article' },
    });
  });

  it('asks for the first unanswered question before moving on', () => {
    expect(checkQuestionAnswers(step, typeUnanswered, { complete: true })).toEqual({
      ok: false,
      message: 'Answer "What type of article is it?" to continue',
    });
  });

  it('keeps only the answered questions when the author finishes later', () => {
    expect(checkQuestionAnswers(step, typeUnanswered, { complete: false })).toEqual({
      ok: true,
      entries: { research: 'field' },
    });
  });

  it('refuses an answer that is not one of the option ids', () => {
    expect(checkQuestionAnswers(step, { research: 'Field trial' }, { complete: false })).toEqual({
      ok: false,
      message: 'Unknown answer for "How would you describe your research?"',
    });
  });

  it('stops on Next at an answer that stops the form', () => {
    const posted = { research: 'epidemiology', 'article-type': 'article' };
    expect(checkQuestionAnswers(step, posted, { complete: true })).toEqual({
      ok: false,
      message: 'Change your answer to "How would you describe your research?" to continue',
    });
  });

  it('stops before asking for an unanswered question', () => {
    expect(checkQuestionAnswers(step, { research: 'epidemiology' }, { complete: true })).toEqual({
      ok: false,
      message: 'Change your answer to "How would you describe your research?" to continue',
    });
  });

  it('keeps an answer that stops the form when the author finishes later', () => {
    const posted = { research: 'epidemiology', 'article-type': 'article' };
    expect(checkQuestionAnswers(step, posted, { complete: false })).toEqual({
      ok: true,
      entries: posted,
    });
  });
});
