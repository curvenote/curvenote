// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { QuestionsStepConfig } from '../schema.js';
import { QuestionsStep } from './QuestionsStep.js';
import { postedForm } from './test/postedForm.js';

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
});
