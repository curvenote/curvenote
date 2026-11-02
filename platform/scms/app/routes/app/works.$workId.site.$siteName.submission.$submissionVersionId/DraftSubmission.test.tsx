/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type * as ReactRouter from 'react-router';
import type * as ScmsCore from '@curvenote/scms-core';
import type { DraftLoaderData } from './draft.server';
import { DraftSubmission } from './DraftSubmission';

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  return {
    ...actual,
    Form: ({ children, action }: { children: ReactNode; action: string }) => (
      <form action={action}>{children}</form>
    ),
    useActionData: () => undefined,
    useNavigation: () => ({ state: 'idle' }),
    useRouteLoaderData: () => undefined,
  };
});

vi.mock('@curvenote/scms-core', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsCore>();
  return {
    ...actual,
    PageFrame: ({ children }: { children: ReactNode }) => <main>{children}</main>,
  };
});

const draftPath = '/app/works/w_4f2a/site/neuro-letters/submission/sv_81c2';

function render(stepIndex: number, submitUnavailable?: string) {
  const data = {
    mode: 'draft',
    workId: 'w_4f2a',
    siteName: 'neuro-letters',
    submissionVersionId: 'sv_81c2',
    siteTitle: 'Neuro Letters',
    template: {
      id: 'curvenote-article',
      version: 1,
      title: 'Curvenote article',
      submitUnavailable,
      steps: [
        { type: 'kind-and-collection', title: 'Categorize' },
        { type: 'preview', title: 'Preview & submit' },
      ],
    },
    stepIndex,
    workVersionId: 'wv_v3',
    collections: [],
    siteKinds: [],
    revision: false,
    choice: {},
  } as unknown as DraftLoaderData;
  return renderToStaticMarkup(
    <MemoryRouter>
      <DraftSubmission data={data} workTitle="A careful note-taking strategy" />
    </MemoryRouter>,
  );
}

describe('DraftSubmission', () => {
  it('posts Categorize to its own step, with Next and no Back', () => {
    const html = render(0);
    expect(html).toContain(`action="${draftPath}?step=1"`);
    expect(html).not.toContain('name="step"');
    expect(html).toMatch(/value="next"[^>]*>Next/);
    expect(html).not.toContain('>Back<');
    expect(html).not.toContain('>Submit<');
  });

  it('offers Back and Submit on the last step', () => {
    const html = render(1);
    expect(html).toContain(`action="${draftPath}?step=2"`);
    expect(html).toMatch(new RegExp(`href="${draftPath}\\?step=1"[^>]*>Back<`));
    expect(html).toMatch(/value="submit"[^>]*>Submit/);
    expect(html).not.toMatch(/value="next"/);
  });

  it('shows Submit disabled, with the reason, when the form cannot be sent yet', () => {
    const html = render(1, "Sending to Deposit Site isn't available yet. Your draft is saved.");
    expect(html).toMatch(/<button(?=[^>]*value="submit")(?=[^>]*disabled="")/);
    expect(html).toContain(
      'Sending to Deposit Site isn&#x27;t available yet. Your draft is saved.',
    );
  });

  it('puts Back at the left edge, away from the other buttons', () => {
    expect(render(1)).toMatch(/<a [^>]*class="[^"]*\bmr-auto\b[^"]*"[^>]*>Back</);
  });
});
