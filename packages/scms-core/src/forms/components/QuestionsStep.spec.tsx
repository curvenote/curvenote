// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { QuestionsStepConfig } from '../schema.js';
import { QuestionsStep } from './QuestionsStep.js';
import { postedForm, renderedForm } from './test/postedForm.js';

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

const saved = { research: 'field' };

function render(props: Partial<Parameters<typeof QuestionsStep>[0]> = {}) {
  return renderToStaticMarkup(<QuestionsStep step={step} answers={saved} {...props} />);
}

describe('QuestionsStep', () => {
  it('puts the answers in one bordered panel, a row per option', () => {
    expect(render()).toMatch(
      /<div role="radiogroup"[^>]*class="[^"]*rounded-md border divide-y[^"]*bg-background/,
    );
  });

  it('tints the picked answer', () => {
    expect(render()).toMatch(/<div class="[^"]*bg-primary\/5[^"]*">(?:(?!<\/div>).)*Field trial/);
  });

  it('shows a stopping answer as a red notice under its question', () => {
    const html = render({ answers: { research: 'epidemiology' } });
    expect(html).toMatch(
      /role="alert"(?:(?!<\/fieldset>).)*<strong>This submission can’t continue\.<\/strong> Test Site only takes/,
    );
    expect(html).toContain('cn-alert-variant-destructive');
  });

  it('shows every question with its options', () => {
    const html = render();
    for (const text of ['What type of article is it?', 'Lab study', 'Review', 'Note']) {
      expect(html).toContain(text);
    }
  });

  it('posts the saved answer and nothing for an unanswered question', async () => {
    const posted = await postedForm(<QuestionsStep step={step} answers={saved} />);
    expect([...posted.entries()]).toEqual([['answer:research', 'field']]);
  });

  it('posts nothing for a saved answer that is no longer an option', async () => {
    const posted = await postedForm(
      <QuestionsStep step={step} answers={{ research: 'opinion' }} />,
    );
    expect([...posted.entries()]).toEqual([]);
  });

  it('posts the option the author picks instead of the saved one', async () => {
    const posted = await postedForm(<QuestionsStep step={step} answers={saved} />, 'Review');
    expect([...posted.entries()]).toEqual([['answer:research', 'review']]);
  });

  it('posts each answer under its own question', async () => {
    const posted = await postedForm(<QuestionsStep step={step} answers={saved} />, 'Note');
    expect([...posted.entries()]).toEqual([
      ['answer:research', 'field'],
      ['answer:article-type', 'note'],
    ]);
  });

  it('answers the question whose option was clicked when ids run together', async () => {
    const runTogether: QuestionsStepConfig = {
      type: 'questions',
      title: 'About the article',
      questions: [
        {
          id: 'article',
          title: 'Which article?',
          options: [
            { id: 'type-note', label: 'Type note' },
            { id: 'other', label: 'Other' },
          ],
        },
        {
          id: 'article-type',
          title: 'Which type?',
          options: [
            { id: 'note', label: 'Note' },
            { id: 'review', label: 'Review' },
          ],
        },
      ],
    };
    const posted = await postedForm(<QuestionsStep step={runTogether} answers={{}} />, 'Note');
    expect([...posted.entries()]).toEqual([['answer:article-type', 'note']]);
  });

  it("shows each answer's label without inputs when read-only", () => {
    const html = render({ readOnly: true });
    expect(html).toContain('Field trial');
    expect(html).toContain('Not answered');
    expect(html).not.toContain('Lab study');
    expect(html).not.toContain('<input');
  });

  it('shows the stop message once the author picks an answer that stops the form', async () => {
    const before = render();
    expect(before).not.toContain(OUT_OF_SCOPE);
    const { form } = await renderedForm(
      <QuestionsStep step={step} answers={saved} />,
      'Epidemiological research',
    );
    expect(form.querySelector('[role="alert"]')?.textContent).toBe(
      `This submission can’t continue. ${OUT_OF_SCOPE}`,
    );
  });

  it('tells the page when the picked answers stop the form, and when they no longer do', async () => {
    const onStopChange = vi.fn();
    await renderedForm(
      <QuestionsStep step={step} answers={saved} onStopChange={onStopChange} />,
      'Epidemiological research',
    );
    expect(onStopChange).toHaveBeenLastCalledWith(true);
    await renderedForm(
      <QuestionsStep
        step={step}
        answers={{ research: 'epidemiology' }}
        onStopChange={onStopChange}
      />,
      'Field trial',
    );
    expect(onStopChange).toHaveBeenLastCalledWith(false);
  });

  it('shows the stop message for a saved answer that stops the form', () => {
    expect(render({ answers: { research: 'epidemiology' } })).toContain(OUT_OF_SCOPE);
  });

  it('posts the saved answer of a dropdown question', async () => {
    const subjects: QuestionsStepConfig = {
      type: 'questions',
      title: 'Categorize',
      questions: [
        {
          id: 'subject',
          title: 'Subject area',
          display: 'select',
          options: [
            { id: 'biochemistry', label: 'Biochemistry' },
            { id: 'bioinformatics', label: 'Bioinformatics' },
          ],
        },
      ],
    };
    const { posted, form } = await renderedForm(
      <QuestionsStep step={subjects} answers={{ subject: 'bioinformatics' }} />,
    );
    expect([...posted.entries()]).toEqual([['answer:subject', 'bioinformatics']]);
    const combobox = form.querySelector('[role="combobox"][aria-label="Subject area"]');
    expect(combobox?.textContent).toBe('Bioinformatics');
  });
});
