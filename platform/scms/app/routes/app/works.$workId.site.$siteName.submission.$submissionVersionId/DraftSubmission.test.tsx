/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type * as ReactRouter from 'react-router';
import type * as ScmsCore from '@curvenote/scms-core';
import type { DraftLoaderData } from './draft.server';
import { DraftSubmission } from './DraftSubmission';

let fetchers: { state: string; formData?: FormData }[] = [];
let layout: unknown;

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  return {
    ...actual,
    Form: ({ children, action }: { children: ReactNode; action: string }) => (
      <form action={action}>{children}</form>
    ),
    useActionData: () => undefined,
    useNavigation: () => ({ state: 'idle' }),
    useFetchers: () => fetchers,
    useRouteLoaderData: () => layout,
  };
});

vi.mock('@curvenote/scms-core', async (importOriginal) => {
  const actual = await importOriginal<typeof ScmsCore>();
  return {
    ...actual,
    PageFrame: ({ children }: { children: ReactNode }) => <main>{children}</main>,
  };
});

vi.mock('../works.$workId/useClientCheckServices', () => ({
  useClientCheckServices: () => [],
}));

const draftPath = '/app/works/w_4f2a/site/neuro-letters/submission/sv_81c2';

type RenderOptions = {
  submitUnavailable?: string;
  steps?: ScmsCore.FormStep[];
  checksRows?: ScmsCore.ChecksRow[];
  workFiles?: ScmsCore.WorkFile[];
  questionAnswers?: ScmsCore.QuestionAnswers;
};

function render(
  stepIndex: number,
  { submitUnavailable, steps, checksRows, workFiles, questionAnswers }: RenderOptions = {},
) {
  const data = {
    mode: 'draft',
    workId: 'w_4f2a',
    siteName: 'neuro-letters',
    submissionVersionId: 'sv_81c2',
    siteTitle: 'Neuro Letters',
    site: { title: 'Neuro Letters', description: 'Letters in neuroscience', metadata: {} },
    domain: 'neuro-letters.curve.space',
    template: {
      id: 'curvenote-article',
      version: 1,
      title: 'Curvenote article',
      submitUnavailable,
      steps: steps ?? [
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
    checksRows,
    workFiles: workFiles ?? [],
    questionAnswers: questionAnswers ?? {},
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
    const html = render(1, {
      submitUnavailable: "Sending to Deposit Site isn't available yet. Your draft is saved.",
    });
    expect(html).toMatch(/<button(?=[^>]*value="submit")(?=[^>]*disabled="")/);
    expect(html).toContain(
      'Sending to Deposit Site isn&#x27;t available yet. Your draft is saved.',
    );
  });

  it('says nothing reaches the site before Submit, at the left edge of the footer', () => {
    expect(render(1)).toMatch(
      /<p [^>]*class="[^"]*\bmr-auto\b[^"]*"[^>]*>Nothing reaches Neuro Letters until you submit\.</,
    );
  });

  it('names the next step on Next and the site on Submit', () => {
    expect(render(0)).toMatch(/value="next"[^>]*>Next: Preview &amp; submit/);
    expect(render(1)).toMatch(/value="submit"[^>]*>Submit to Neuro Letters/);
  });

  it('saves and closes the draft for later', () => {
    expect(render(0)).toMatch(/value="finish-later"[^>]*>Save and close</);
  });

  it('shows where the draft goes, under a Draft badge', () => {
    const html = render(0);
    expect(html).toContain('Draft');
    expect(html).toContain('Submitting to');
    expect(html).toContain('neuro-letters.curve.space');
  });

  it('shows the Checks step, and in Preview folds its passing rows into a count', () => {
    const steps: ScmsCore.FormStep[] = [
      { type: 'checks', title: 'Checks' },
      { type: 'preview', title: 'Preview & submit' },
    ];
    const checksRows = [
      { id: 'title', label: 'Title', value: 'A careful note-taking strategy', issues: [] },
    ];
    expect(render(0, { steps, checksRows })).toContain('From your work');
    expect(render(1, { steps, checksRows })).toContain('1 check passed');
  });

  it.each(['update-title', 'update-author-metadata'])(
    'waits for the %s save before Next',
    (intent) => {
      const formData = new FormData();
      formData.set('intent', intent);
      fetchers = [{ state: 'submitting', formData }];
      expect(render(0)).toMatch(/<button(?=[^>]*value="next")(?=[^>]*disabled="")/);
      fetchers = [{ state: 'idle', formData }];
      expect(render(0)).not.toMatch(/<button(?=[^>]*value="next")(?=[^>]*disabled="")/);
      fetchers = [];
    },
  );
  it('keeps Next disabled while a saved answer stops the form', () => {
    const steps: ScmsCore.FormStep[] = [
      {
        type: 'questions',
        title: 'Scope',
        questions: [
          {
            id: 'research',
            title: 'How would you describe your research?',
            options: [
              { id: 'lab', label: 'Lab study' },
              { id: 'epidemiology', label: 'Epidemiology', stop: 'Neuro Letters takes lab work.' },
            ],
          },
        ],
      },
      { type: 'preview', title: 'Preview & submit' },
    ];
    const nextDisabled = /<button(?=[^>]*value="next")(?=[^>]*disabled="")/;
    expect(render(0, { steps, questionAnswers: { research: 'epidemiology' } })).toMatch(
      nextDisabled,
    );
    expect(render(0, { steps, questionAnswers: { research: 'lab' } })).not.toMatch(nextDisabled);
  });

  it('keeps the Summary step title for screen readers only, so the work title leads', () => {
    expect(render(1)).toMatch(/class="[^"]*sr-only[^"]*"[^>]*>Preview &amp; submit</);
    expect(render(0)).not.toMatch(/sr-only[^"]*"[^>]*>Categorize</);
  });

  it('counts the files included in the submission in the Summary', () => {
    const steps: ScmsCore.FormStep[] = [
      {
        type: 'files',
        title: 'Files',
        certification: 'I confirm these are the files.',
        slots: [{ slot: 'manuscript', label: 'Manuscript' }],
      },
      { type: 'preview', title: 'Preview & submit' },
    ];
    const workFiles = [
      { path: 'manuscript/nutrition.docx', name: 'nutrition.docx', slot: 'manuscript' },
      { path: 'other/notes.txt', name: 'notes.txt', slot: 'other' },
    ];
    expect(render(1, { steps, workFiles })).toContain('Files · 1 included');
  });
  it.each([
    [true, 'Draft · Nov 04, 2026'],
    [false, 'v1 · Nov 04, 2026'],
  ])(
    'labels the work version with its number, or Draft while it is a draft (%s)',
    (draft, label) => {
      layout = {
        versions: [{ id: 'wv_v3', draft, date_created: '2026-11-04T10:00:00.000Z', authors: [] }],
      };
      expect(render(0)).toContain(label);
      layout = undefined;
    },
  );
});
