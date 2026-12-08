/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import type * as ReactRouter from 'react-router';
import type * as ScmsCore from '@curvenote/scms-core';
import type { DraftLoaderData } from './draft.server';
import { DraftStepsMenu } from './DraftStepsMenu';

const published = [
  { id: 'wv_v3', draft: false, date_created: '2026-11-16T10:00:00.000Z', authors: [] },
];
let versions: unknown[] = published;
const workTitle = 'A careful note-taking strategy';

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactRouter>();
  return {
    ...actual,
    useRouteLoaderData: () => ({ versions, work: { id: 'w_4f2a', title: workTitle } }),
  };
});

const missingAbstract = {
  id: 'abstract',
  label: 'Abstract',
  value: '',
  issues: [{ message: 'x' }],
};
const missingLicense = { id: 'license', label: 'License', value: '', issues: [{ message: 'y' }] };

function render(stepIndex: number, checksRows: ScmsCore.ChecksRow[], lane = 'confirmed') {
  const data = {
    workId: 'w_4f2a',
    siteName: 'test-site',
    submissionVersionId: 'sv_81c2',
    siteTitle: 'Test Site',
    site: { title: 'Test Site', description: null, metadata: {} },
    template: {
      steps: [
        { type: 'questions', title: 'Scope', questions: [] },
        { type: 'checks', title: 'Checks' },
        { type: 'preview', title: 'Summary' },
      ],
    },
    stepIndex,
    workVersionId: 'wv_v3',
    lane,
    checksRows,
  } as unknown as DraftLoaderData;
  return renderToStaticMarkup(
    <MemoryRouter>
      <DraftStepsMenu data={data} />
    </MemoryRouter>,
  );
}

describe('DraftStepsMenu', () => {
  it('shows the site, the Draft badge and the work version at the top', () => {
    const html = render(0, []);
    expect(html).toContain('Test Site');
    expect(html).toContain('Draft');
    expect(html).toContain('Work version v1 · Nov 16, 2026');
  });

  it('names the draft version on the new-version lane', () => {
    versions = [
      { id: 'wv_v1', draft: false, date_created: '2026-11-10T10:00:00.000Z', authors: [] },
      { id: 'wv_v3', draft: true, date_created: '2026-11-16T10:00:00.000Z', authors: [] },
    ];
    expect(render(0, [], 'new-version')).toContain('Work version 2 · Draft');
    expect(render(0, [], 'confirmed')).not.toContain('Work version 2');
    versions = published;
  });

  it('counts the missing checks on the Checks step', () => {
    expect(render(2, [missingAbstract, missingLicense])).toMatch(
      /Checks<\/span>(?:(?!<\/a>).)*2 missing/,
    );
  });

  it('shows no badge when nothing is missing', () => {
    expect(render(2, [])).not.toContain('missing');
  });

  it('names the work version without repeating Draft', () => {
    versions = [
      { id: 'wv_v3', draft: true, date_created: '2026-11-16T10:00:00.000Z', authors: [] },
    ];
    expect(render(0, [])).toContain('Work version Nov 16, 2026');
    versions = published;
  });

  it('leaves out the work version line when the version is not known yet', () => {
    versions = [];
    expect(render(0, [])).not.toContain('Work version');
    versions = published;
  });

  it('lists the steps, linking only the ones already reached', () => {
    const html = render(1, []);
    expect(html).toMatch(/<a [^>]*href="[^"]*\?step=1"[^>]*>(?:(?!<\/a>).)*Scope/);
    expect(html).toMatch(/aria-disabled="true"[^>]*>(?:(?!<\/span>).)*<span[^>]*>Summary/);
  });

  it('goes back to the work once it has a finished version', () => {
    expect(render(0, [])).toMatch(/href="\/app\/works\/w_4f2a"[^>]*>(?:(?!<\/a>).)*A careful/);
  });

  it('goes back to Works while the work has only a draft version', () => {
    versions = [
      { id: 'wv_v3', draft: true, date_created: '2026-11-16T10:00:00.000Z', authors: [] },
    ];
    expect(render(0, [])).toMatch(/href="\/app\/works"[^>]*>(?:(?!<\/a>).)*Works/);
    versions = published;
  });
});
