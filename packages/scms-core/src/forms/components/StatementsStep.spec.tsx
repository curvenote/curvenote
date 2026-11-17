// @vitest-environment jsdom
// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { StatementsStepConfig } from '../schema.js';
import { StatementsStep } from './StatementsStep.js';
import { postedForm } from './test/postedForm.js';

const step: StatementsStepConfig = {
  type: 'statements',
  title: 'Policies',
  statements: [
    { id: 'authors-approved', text: 'Every author approved this submission.' },
    { id: 'not-published', text: 'This manuscript has not been published by a journal.' },
  ],
};

const accepted = { 'authors-approved': 'Every author approved this submission.' };

const reworded = { 'authors-approved': 'Every author approved it.' };

function render(props: Partial<Parameters<typeof StatementsStep>[0]> = {}) {
  return renderToStaticMarkup(<StatementsStep step={step} accepted={accepted} {...props} />);
}

describe('StatementsStep', () => {
  it('puts the statements in one white panel', () => {
    expect(render()).toMatch(/class="[^"]*rounded-md border divide-y[^"]*bg-background/);
  });

  it('shows every statement', () => {
    const html = render();
    expect(html).toContain('Every author approved this submission.');
    expect(html).toContain('This manuscript has not been published by a journal.');
  });

  it('posts only the statements the author accepted', async () => {
    const posted = await postedForm(<StatementsStep step={step} accepted={accepted} />);
    expect([...posted.entries()]).toEqual([['statement:authors-approved', 'on']]);
  });

  it('leaves a statement unticked when its text changed since the author accepted it', async () => {
    const posted = await postedForm(<StatementsStep step={step} accepted={reworded} />);
    expect([...posted.entries()]).toEqual([]);
    expect(render({ accepted: reworded, readOnly: true })).not.toContain('aria-label="Accepted"');
  });

  it('says which statements were accepted, without inputs, when read-only', () => {
    const html = render({ readOnly: true });
    expect(html).toContain('aria-label="Accepted"');
    expect(html).toContain('aria-label="Not accepted"');
    expect(html).not.toContain('<input');
  });

  it('posts a statement the author ticks, beside the one already accepted', async () => {
    const posted = await postedForm(
      <StatementsStep step={step} accepted={accepted} />,
      'This manuscript has not been published by a journal.',
    );
    expect([...posted.entries()]).toEqual([
      ['statement:authors-approved', 'on'],
      ['statement:not-published', 'on'],
    ]);
  });

  it('posts nothing for a statement the author unticks', async () => {
    const posted = await postedForm(
      <StatementsStep step={step} accepted={accepted} />,
      'Every author approved this submission.',
    );
    expect([...posted.entries()]).toEqual([]);
  });
});
