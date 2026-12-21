// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect } from 'vitest';
import {
  LEAVE_OUT_SLOT,
  type FormTemplate,
  type QuestionsStepConfig,
  type StatementsStepConfig,
} from './schema.js';
import {
  formTemplateStamp,
  isFormDraft,
  readAcceptedStatements,
  readFilesAnswers,
  readFormDraft,
  readQuestionAnswers,
  readResumeStep,
  withAnswerSlots,
  withFilesAnswers,
  withFormAnswers,
  withResumeStep,
  withStepEntries,
} from './stamp.js';

const article: FormTemplate = {
  id: 'curvenote-article',
  version: 1,
  title: 'Curvenote article',
  steps: [{ type: 'kind-and-collection', title: 'Categorize' }],
};

describe('formTemplateStamp', () => {
  it('stamps a template with its id and version', () => {
    expect(formTemplateStamp(article)).toEqual({
      template: 'curvenote-article',
      version: 1,
    });
  });
});

describe('readFormDraft', () => {
  const stamped = { form: { template: 'curvenote-article', version: 1 } };

  it('reads the template stamp of a draft a form is filling in', () => {
    expect(readFormDraft({ status: 'DRAFT', metadata: stamped })).toEqual({
      template: 'curvenote-article',
      version: 1,
    });
  });

  it.each([[{}], [null], [undefined], [{ form: 'x' }], [{ form: { template: 'a' } }]])(
    'reads no stamp from a draft with metadata %j',
    (metadata) => {
      expect(readFormDraft({ status: 'DRAFT', metadata })).toBeUndefined();
    },
  );

  it('reads no stamp from a version that was submitted', () => {
    expect(readFormDraft({ status: 'PENDING', metadata: stamped })).toBeUndefined();
  });
});

describe('isFormDraft', () => {
  it('is a draft a form is filling in', () => {
    const metadata = { form: { template: 'curvenote-article', version: 1 } };
    expect(isFormDraft({ status: 'DRAFT', metadata })).toBe(true);
  });

  it('is not a draft without a template stamp', () => {
    expect(isFormDraft({ status: 'DRAFT', metadata: {} })).toBe(false);
  });
});

describe('readFilesAnswers', () => {
  const answers = {
    certified: true,
    files: { 'manuscript/nutrition.docx': { slot: 'manuscript', label: 'Main text' } },
  };

  it('reads the answers saved beside the template stamp', () => {
    const metadata = { form: { template: 'deposit-form', version: 1, files: answers } };
    expect(readFilesAnswers(metadata)).toEqual(answers);
  });

  it('reads nothing from a draft that never saved Files', () => {
    expect(readFilesAnswers({ form: { template: 'deposit-form', version: 1 } })).toBeUndefined();
  });

  it('reads nothing from malformed answers, and the draft keeps its stamp', () => {
    const metadata = { form: { template: 'deposit-form', version: 1, files: 'x' } };
    expect(readFilesAnswers(metadata)).toBeUndefined();
    expect(readFormDraft({ status: 'DRAFT', metadata })).toEqual({
      template: 'deposit-form',
      version: 1,
    });
  });
});

describe('withFilesAnswers', () => {
  const answers = {
    certified: false,
    files: { 'manuscript/nutrition.docx': { slot: 'manuscript', label: 'Main text' } },
  };

  it('saves the answers beside the stamp and keeps the rest of the metadata', () => {
    const metadata = { checks: ['ok'], form: { template: 'deposit-form', version: 1 } };
    expect(withFilesAnswers(metadata, answers)).toEqual({
      checks: ['ok'],
      form: { template: 'deposit-form', version: 1, files: answers },
    });
  });

  it('replaces answers saved before', () => {
    const metadata = {
      form: { template: 'deposit-form', version: 1, files: { certified: true, files: {} } },
    };
    expect(withFilesAnswers(metadata, answers)).toEqual({
      form: { template: 'deposit-form', version: 1, files: answers },
    });
  });
});

describe('withAnswerSlots', () => {
  const metadata = {
    title: 'Nutrition',
    files: {
      'draft/manuscript/old.docx': { name: 'old.docx', slot: 'manuscript' },
      'draft/other/new.docx': { name: 'new.docx', slot: 'other' },
      'draft/figures/fig1.png': { name: 'fig1.png', slot: 'figures' },
    },
  };
  const answers = {
    certified: true,
    files: {
      'draft/manuscript/old.docx': { slot: LEAVE_OUT_SLOT, label: '' },
      'draft/other/new.docx': { slot: 'manuscript', label: 'Main text' },
      'draft/figures/fig1.png': { label: 'Figure 1' },
      'draft/gone.pdf': { slot: 'supplementary', label: 'Gone' },
    },
  };

  it('moves each file to the slot the author chose, and a left-out file to the given slot', () => {
    expect(withAnswerSlots(metadata, answers, 'other')).toEqual({
      title: 'Nutrition',
      files: {
        'draft/manuscript/old.docx': { name: 'old.docx', slot: 'other' },
        'draft/other/new.docx': { name: 'new.docx', slot: 'manuscript' },
        'draft/figures/fig1.png': { name: 'fig1.png', slot: 'figures' },
      },
    });
  });
});

describe('withFormAnswers', () => {
  const files = { certified: true, files: {} };
  const metadata = { form: { template: 'deposit-form', version: 1, files } };
  const notPublished = { 'not-published': 'Not published by a journal.' };

  it('saves answers and statements beside the stamp and the Files answers', () => {
    const saved = withFormAnswers(metadata, {
      questions: { research: 'lab' },
      statements: notPublished,
    });
    expect(saved).toEqual({
      form: {
        template: 'deposit-form',
        version: 1,
        files,
        questions: { research: 'lab' },
        statements: notPublished,
      },
    });
    expect(readQuestionAnswers(saved)).toEqual({ research: 'lab' });
    expect(readAcceptedStatements(saved)).toEqual(notPublished);
  });

  it('leaves the statements alone when it saves only answers', () => {
    const accepted = withFormAnswers(metadata, { statements: notPublished });
    const saved = withFormAnswers(accepted, { questions: { research: 'review' } });
    expect(readAcceptedStatements(saved)).toEqual(notPublished);
  });

  it('reads no answers and no statements before the author saves any', () => {
    expect(readQuestionAnswers(metadata)).toEqual({});
    expect(readAcceptedStatements(metadata)).toEqual({});
  });

  it('reads no answers from malformed answers, and the draft keeps its stamp', () => {
    const malformed = { form: { template: 'deposit-form', version: 1, questions: ['x'] } };
    expect(readQuestionAnswers(malformed)).toEqual({});
    expect(readFormDraft({ status: 'DRAFT', metadata: malformed })).toEqual({
      template: 'deposit-form',
      version: 1,
    });
  });

  it('reads statements saved as a list as not accepted', () => {
    const list = [{ id: 'not-published', text: 'Not published by a journal.' }];
    const listed = { form: { ...metadata.form, statements: list } };
    expect(readAcceptedStatements(listed)).toEqual({});
    expect(readFormDraft({ status: 'DRAFT', metadata: listed })).toEqual({
      template: 'deposit-form',
      version: 1,
    });
  });
});

describe('withStepEntries', () => {
  const questions: QuestionsStepConfig = {
    type: 'questions',
    title: 'About the research',
    questions: [
      {
        id: 'research',
        title: 'How would you describe your research?',
        options: [
          { id: 'lab', label: 'Lab study' },
          { id: 'field', label: 'Field trial' },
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

  const statements: StatementsStepConfig = {
    type: 'statements',
    title: 'Policies',
    statements: [
      { id: 'authors-approved', text: 'Every author approved this submission.' },
      { id: 'not-published', text: 'Not published by a journal.' },
    ],
  };

  const stamp = { template: 'deposit-form', version: 1 };

  it("replaces this step's answers and keeps those of other steps", () => {
    const answers = { research: 'lab', 'article-type': 'note', funding: 'public' };
    const saved = withStepEntries({ form: { ...stamp, questions: answers } }, questions, {
      research: 'field',
    });
    expect(readQuestionAnswers(saved)).toEqual({ funding: 'public', research: 'field' });
  });

  it("unticks this step's statements and keeps those of other steps", () => {
    const accepted = {
      'data-shared': 'The data is shared.',
      'authors-approved': 'Every author approved this submission.',
      'not-published': 'Not published by a journal.',
    };
    const saved = withStepEntries({ form: { ...stamp, statements: accepted } }, statements, {});
    expect(readAcceptedStatements(saved)).toEqual({ 'data-shared': 'The data is shared.' });
  });

  it('replaces an accepted statement whose text changed with the text accepted now', () => {
    const reworded = { 'authors-approved': 'Every author approved it.' };
    const now = { 'authors-approved': 'Every author approved this submission.' };
    const saved = withStepEntries({ form: { ...stamp, statements: reworded } }, statements, now);
    expect(readAcceptedStatements(saved)).toEqual(now);
  });

  it('leaves the answers alone when it saves statements', () => {
    const answers = { research: 'lab' };
    const saved = withStepEntries({ form: { ...stamp, questions: answers } }, statements, {
      'not-published': 'Not published by a journal.',
    });
    expect(readQuestionAnswers(saved)).toEqual(answers);
  });
});

describe('withResumeStep', () => {
  const files = { certified: true, files: {} };
  const metadata = { checks: ['ok'], form: { template: 'deposit-form', version: 1, files } };
  const onPolicies = { index: 2, version: 1 };

  it('saves the step to resume at beside the answers and keeps the rest of the metadata', () => {
    const saved = withResumeStep(metadata, onPolicies);
    expect(saved).toEqual({
      checks: ['ok'],
      form: {
        template: 'deposit-form',
        version: 1,
        files,
        resumeStep: { ...onPolicies, furthest: 2 },
      },
    });
    expect(readResumeStep(saved)).toEqual({ ...onPolicies, furthest: 2 });
  });

  it('keeps the furthest step when the author goes back', () => {
    const deep = withResumeStep(metadata, { index: 3, version: 1 });
    const back = withResumeStep(deep, { index: 1, version: 1 });
    expect(readResumeStep(back)).toEqual({ index: 1, version: 1, furthest: 3 });
  });

  it('moves the furthest step forward when the author goes past it', () => {
    const deep = withResumeStep(metadata, { index: 1, version: 1 });
    expect(readResumeStep(withResumeStep(deep, { index: 3, version: 1 }))?.furthest).toBe(3);
  });

  it('counts the saved step as the furthest for a draft saved before it was kept', () => {
    const old = { form: { ...metadata.form, resumeStep: { index: 3, version: 1 } } };
    const back = withResumeStep(old, { index: 1, version: 1 });
    expect(readResumeStep(back)).toEqual({ index: 1, version: 1, furthest: 3 });
  });

  it('starts the furthest step over when the form changed version', () => {
    const deep = withResumeStep(metadata, { index: 3, version: 1 });
    expect(readResumeStep(withResumeStep(deep, { index: 1, version: 2 }))).toEqual({
      index: 1,
      version: 2,
      furthest: 1,
    });
  });

  it('reads no step from a draft that never saved one', () => {
    expect(readResumeStep(metadata)).toBeUndefined();
  });

  it.each([[{ index: -1, version: 1 }], [{ index: 2 }], [2]])(
    'reads no step from %j, and the draft keeps its stamp',
    (resumeStep) => {
      const malformed = { form: { ...metadata.form, resumeStep } };
      expect(readResumeStep(malformed)).toBeUndefined();
      expect(isFormDraft({ status: 'DRAFT', metadata: malformed })).toBe(true);
    },
  );
});
