// @vitest-environment jsdom
/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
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
    Form: ({ children, action, id }: { children: ReactNode; action: string; id?: string }) => (
      <form id={id} action={action}>
        {children}
      </form>
    ),
    useActionData: () => undefined,
    useNavigation: () => ({ state: 'idle' }),
    useFetchers: () => fetchers,
    useFetcher: () => ({ state: 'idle', submit: vi.fn() }),
    useBlocker: () => ({ state: 'unblocked' }),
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
  addedPaths?: string[];
};

function render(
  stepIndex: number,
  {
    submitUnavailable,
    steps,
    checksRows,
    workFiles,
    questionAnswers,
    addedPaths,
  }: RenderOptions = {},
) {
  const data = buildData(stepIndex, {
    submitUnavailable,
    steps,
    checksRows,
    workFiles,
    questionAnswers,
    addedPaths,
  });
  return renderToStaticMarkup(
    <MemoryRouter>
      <DraftSubmission data={data} workTitle="A careful note-taking strategy" />
    </MemoryRouter>,
  );
}

function buildData(
  stepIndex: number,
  { submitUnavailable, steps, checksRows, workFiles, questionAnswers, addedPaths }: RenderOptions,
) {
  return {
    mode: 'draft',
    workId: 'w_4f2a',
    siteName: 'neuro-letters',
    submissionVersionId: 'sv_81c2',
    siteTitle: 'Neuro Letters',
    site: { title: 'Neuro Letters', description: 'Letters in neuroscience', metadata: {} },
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
    furthestStep: stepIndex,
    workVersionId: 'wv_v3',
    collections: [],
    siteKinds: [],
    revision: false,
    choice: {},
    checksRows: checksRows ?? [],
    workFiles: workFiles ?? [],
    questionAnswers: questionAnswers ?? {},
    addedPaths: addedPaths ?? [],
  } as unknown as DraftLoaderData;
}

let root: Root | undefined;

async function mount(addedPaths: string[]) {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  const data = buildData(1, { addedPaths });
  await act(async () =>
    root?.render(
      <MemoryRouter>
        <DraftSubmission data={data} workTitle="A careful note-taking strategy" />
      </MemoryRouter>,
    ),
  );
  return container;
}

function submitButton(container: HTMLElement) {
  return [...container.querySelectorAll('button')].find(
    (button) => button.textContent === 'Submit to Neuro Letters',
  ) as HTMLButtonElement;
}

function dialogButton(name: string) {
  return [...document.body.querySelectorAll('[role="dialog"] button')].find(
    (button) => button.textContent === name,
  ) as HTMLButtonElement;
}

function submitted(container: HTMLElement) {
  const sent = vi.fn((event: Event) => event.preventDefault());
  container.querySelector('form')?.addEventListener('submit', sent);
  return sent;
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

  it('says nothing reaches the site before Submit', () => {
    expect(render(1)).toContain('Nothing reaches Neuro Letters until you submit.');
  });

  it('names the next step on Next and the site on Submit', () => {
    expect(render(0)).toMatch(/value="next"[^>]*>Next: Preview &amp; submit/);
    expect(render(1)).toMatch(/value="submit"[^>]*>Submit to Neuro Letters/);
  });

  it('keeps a step reached after the current one as a link in the stepper', () => {
    const data = buildData(0, {});
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <DraftSubmission
          data={{ ...data, furthestStep: 1 }}
          workTitle="A careful note-taking strategy"
        />
      </MemoryRouter>,
    );
    expect(html).toMatch(/<a [^>]*href="[^"]*step=2"[^>]*>(?:(?!<\/a>).)*Preview &amp; submit/);
  });

  it('shows the version being submitted in the header, after the finished versions', () => {
    layout = {
      versions: [
        { id: 'wv_v1', date_created: '2026-01-01T00:00:00Z', draft: false },
        { id: 'wv_v2', date_created: '2026-02-01T00:00:00Z', draft: false },
        { id: 'wv_v3', date_created: '2026-03-01T00:00:00Z', draft: true },
      ],
    };
    const html = render(0);
    expect(html).toContain('Version 3');
    expect(html).not.toContain('>Draft<');
    layout = undefined;
  });

  it('numbers the first version of a new work as Version 1', () => {
    layout = undefined;
    expect(render(0)).toContain('Version 1');
  });

  it('saves and closes the draft for later', () => {
    expect(render(0)).toMatch(/value="finish-later"[^>]*>Save and close</);
  });

  it('no longer shows where the draft goes above the form', () => {
    const html = render(0);
    expect(html).not.toContain('Submitting to');
    expect(html).not.toContain('neuro-letters.curve.space');
  });

  it('lays out a test-site form with three steps the same way', () => {
    const steps: ScmsCore.FormStep[] = [
      { type: 'kind-and-collection', title: 'Categorize' },
      { type: 'checks', title: 'Checks' },
      { type: 'preview', title: 'Preview & submit' },
    ];
    const html = render(1, { steps, checksRows: [] });
    expect(html).toMatch(/<h2 [^>]*>Checks<\/h2>/);
  });

  it('shows the Checks step, and in the Summary sums it up in a line', () => {
    const steps: ScmsCore.FormStep[] = [
      { type: 'checks', title: 'Checks' },
      { type: 'preview', title: 'Preview & submit' },
    ];
    const checksRows = [
      { id: 'title', label: 'Title', value: 'A careful note-taking strategy', issues: [] },
    ];
    expect(render(0, { steps, checksRows })).toContain('A careful note-taking strategy');
    expect(render(1, { steps, checksRows })).toContain('Nothing missing from your paper');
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
    expect(render(1)).toMatch(/<h2 class="[^"]*sr-only[^"]*"[^>]*>Preview &amp; submit</);
    expect(render(0)).not.toMatch(/<h2 class="[^"]*sr-only[^"]*"[^>]*>Categorize</);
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

  describe('when files were added', () => {
    afterEach(() => {
      act(() => root?.unmount());
      document.body.innerHTML = '';
      vi.unstubAllGlobals();
    });

    it('asks before submitting, naming the one file added', async () => {
      const container = await mount(['other/a.pdf']);
      const sent = submitted(container);
      await act(async () => submitButton(container).click());
      const dialog = document.body.querySelector('[role="dialog"]');
      expect(dialog?.textContent).toContain('Submit to Neuro Letters?');
      expect(dialog?.textContent).toContain(
        'You added 1 file. When you submit, a new version of A careful note-taking strategy is saved.',
      );
      expect(sent).not.toHaveBeenCalled();
    });

    it('says files when more than one was added', async () => {
      const container = await mount(['other/a.pdf', 'other/b.pdf']);
      await act(async () => submitButton(container).click());
      expect(document.body.querySelector('[role="dialog"]')?.textContent).toContain(
        'You added 2 files.',
      );
    });

    it('submits the draft form from the dialog', async () => {
      const container = await mount(['other/a.pdf']);
      const sent = submitted(container);
      await act(async () => submitButton(container).click());
      const confirm = dialogButton('Submit to Neuro Letters') as HTMLButtonElement;
      expect(confirm.getAttribute('form')).toBe(container.querySelector('form')?.id);
      expect(confirm.name).toBe('intent');
      expect(confirm.value).toBe('submit');
      await act(async () => confirm.click());
      expect(sent).toHaveBeenCalledTimes(1);
    });

    it('closes on Cancel without submitting', async () => {
      const container = await mount(['other/a.pdf']);
      const sent = submitted(container);
      await act(async () => submitButton(container).click());
      await act(async () => dialogButton('Cancel').click());
      expect(document.body.querySelector('[role="dialog"]')).toBeNull();
      expect(sent).not.toHaveBeenCalled();
    });
  });

  it('submits straight away, with no dialog, when nothing was added', async () => {
    const container = await mount([]);
    const sent = submitted(container);
    await act(async () => submitButton(container).click());
    expect(document.body.querySelector('[role="dialog"]')).toBeNull();
    expect(sent).toHaveBeenCalledTimes(1);
    act(() => root?.unmount());
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });
});
