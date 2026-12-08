// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, it, expect } from 'vitest';
import { formTemplateSchema } from './schema.js';

const curvenoteArticle = {
  id: 'curvenote-article',
  version: 1,
  title: 'Curvenote article',
  steps: [{ type: 'kind-and-collection', title: 'Categorize' }],
};

const depositForm = {
  id: 'deposit-form',
  version: 1,
  title: 'Deposit',
  submitUnavailable: "Sending to Deposit Site isn't available yet. Your draft is saved.",
  steps: [
    {
      type: 'files',
      title: 'Files',
      certification: 'I confirm these are the files to send to Deposit Site.',
      slots: [
        { slot: 'manuscript', label: 'Manuscript', optional: false, multiple: false },
        { slot: 'figures', label: 'Figures' },
      ],
    },
    { type: 'preview', title: 'Preview & submit' },
  ],
};

describe('formTemplateSchema', () => {
  it('accepts the Curvenote article template', () => {
    expect(formTemplateSchema.parse(curvenoteArticle)).toEqual(curvenoteArticle);
  });

  it('rejects a version that is not a positive integer', () => {
    expect(formTemplateSchema.safeParse({ ...curvenoteArticle, version: 0 }).success).toBe(false);
  });

  it('rejects a template without steps', () => {
    expect(formTemplateSchema.safeParse({ ...curvenoteArticle, steps: [] }).success).toBe(false);
  });

  it('accepts a preview step', () => {
    const template = {
      ...curvenoteArticle,
      steps: [...curvenoteArticle.steps, { type: 'preview', title: 'Preview & submit' }],
    };
    expect(formTemplateSchema.safeParse(template).success).toBe(true);
  });

  it('rejects a preview step before the last step', () => {
    const template = {
      ...curvenoteArticle,
      steps: [{ type: 'preview', title: 'Preview & submit' }, ...curvenoteArticle.steps],
    };
    expect(formTemplateSchema.safeParse(template).success).toBe(false);
  });

  it('rejects an unknown step type', () => {
    const template = { ...curvenoteArticle, steps: [{ type: 'payment', title: 'Payment' }] };
    expect(formTemplateSchema.safeParse(template).success).toBe(false);
  });

  it('accepts a Checks step', () => {
    const template = {
      ...curvenoteArticle,
      steps: [{ type: 'checks', title: 'Checks' }, ...curvenoteArticle.steps],
    };
    expect(formTemplateSchema.safeParse(template).success).toBe(true);
  });

  it('accepts a Checks step with the licenses and statements it offers', () => {
    const checks = {
      type: 'checks',
      title: 'Checks',
      licenses: [{ id: 'CC-BY-4.0', label: 'CC BY 4.0' }],
      noFunding: 'Unfunded.',
      noCompetingInterests: 'Nothing to declare.',
    };
    const template = { ...curvenoteArticle, steps: [checks, ...curvenoteArticle.steps] };
    expect(formTemplateSchema.safeParse(template).success).toBe(true);
  });

  it('rejects a Checks step with an empty license list', () => {
    const template = {
      ...curvenoteArticle,
      steps: [{ type: 'checks', title: 'Checks', licenses: [] }, ...curvenoteArticle.steps],
    };
    expect(formTemplateSchema.safeParse(template).success).toBe(false);
  });

  it('accepts a template with a Files step', () => {
    expect(formTemplateSchema.safeParse(depositForm).success).toBe(true);
  });

  it('rejects a Files slot named like the Leave out option', () => {
    const [files, preview] = depositForm.steps;
    const template = {
      ...depositForm,
      steps: [{ ...files, slots: [{ slot: 'leave-out', label: 'Leave out' }] }, preview],
    };
    expect(formTemplateSchema.safeParse(template).success).toBe(false);
  });

  it('accepts a role on each Files slot, and refuses one given to two slots', () => {
    const [files, preview] = depositForm.steps;
    const withRoles = (second: string) => ({
      ...depositForm,
      steps: [
        {
          ...files,
          slots: [
            { slot: 'manuscript', label: 'Manuscript', role: 'manuscript' },
            { slot: 'figures', label: 'Figures', role: second },
          ],
        },
        preview,
      ],
    });
    expect(formTemplateSchema.safeParse(withRoles('figure')).success).toBe(true);
    expect(formTemplateSchema.safeParse(withRoles('manuscript')).success).toBe(false);
  });

  it('refuses the manuscript role on a slot not named manuscript, where the work keeps it', () => {
    const [files, preview] = depositForm.steps;
    const template = {
      ...depositForm,
      steps: [
        { ...files, slots: [{ slot: 'main', label: 'Main text', role: 'manuscript' }] },
        preview,
      ],
    };
    expect(formTemplateSchema.safeParse(template).success).toBe(false);
  });

  it('rejects a Files step without slots', () => {
    const [files, preview] = depositForm.steps;
    const template = { ...depositForm, steps: [{ ...files, slots: [] }, preview] };
    expect(formTemplateSchema.safeParse(template).success).toBe(false);
  });

  describe('questions and statements', () => {
    const questions = {
      type: 'questions',
      title: 'About the research',
      questions: [
        {
          id: 'research',
          title: 'How would you describe it?',
          options: [
            { id: 'lab', label: 'Lab study' },
            { id: 'review', label: 'Review' },
          ],
        },
      ],
    };
    const statements = {
      type: 'statements',
      title: 'Policies',
      statements: [{ id: 'not-published', text: 'This manuscript has not been published.' }],
    };

    function withSteps(...steps: object[]) {
      return { ...curvenoteArticle, steps };
    }

    it('accepts a questions step and a statements step', () => {
      expect(formTemplateSchema.safeParse(withSteps(questions, statements)).success).toBe(true);
    });

    it('rejects a question with one option', () => {
      const question = { ...questions.questions[0], options: [{ id: 'lab', label: 'Lab study' }] };
      const template = withSteps({ ...questions, questions: [question] });
      expect(formTemplateSchema.safeParse(template).success).toBe(false);
    });

    it('rejects a question that repeats an option id', () => {
      const options = [
        { id: 'review', label: 'Review' },
        { id: 'review', label: 'Narrative review' },
      ];
      const question = { ...questions.questions[0], options };
      const template = withSteps({ ...questions, questions: [question] });
      expect(formTemplateSchema.safeParse(template).success).toBe(false);
    });

    it('refuses an empty stop message', () => {
      const options = [
        { id: 'lab', label: 'Lab study' },
        { id: 'review', label: 'Review', stop: '' },
      ];
      const question = { ...questions.questions[0], options };
      const template = withSteps({ ...questions, questions: [question] });
      expect(formTemplateSchema.safeParse(template).success).toBe(false);
    });

    it('rejects the same question id in two steps', () => {
      expect(formTemplateSchema.safeParse(withSteps(questions, questions)).success).toBe(false);
    });

    it('rejects a statement id that is repeated', () => {
      const repeated = {
        ...statements,
        statements: [...statements.statements, ...statements.statements],
      };
      expect(formTemplateSchema.safeParse(withSteps(repeated)).success).toBe(false);
    });
  });

  it('rejects unknown keys', () => {
    expect(formTemplateSchema.safeParse({ ...curvenoteArticle, owner: 'x' }).success).toBe(false);
  });
});
