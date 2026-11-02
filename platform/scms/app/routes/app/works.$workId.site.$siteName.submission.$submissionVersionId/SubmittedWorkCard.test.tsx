/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { WorkVersionForDetailsClient } from '../works.$workId/types';
import { SubmittedWorkCard } from './SubmittedWorkCard';

vi.mock('../works.$workId/MystPackageAccordion', () => ({
  MystPackageAccordion: ({ version }: { version: { id: string; work_id: string } }) => (
    <div>myst-accordion:{`${version.work_id}/${version.id}`}</div>
  ),
}));

const onCdn = { cdn: 'https://prv.curvenote.com/', cdn_key: 'abc.123' };
const docx = { metadata: { files: { f1: { name: 'fgfr-inhibitors.docx' } } } };

function render(version: Partial<WorkVersionForDetailsClient>) {
  return renderToStaticMarkup(
    <SubmittedWorkCard
      workVersion={
        {
          id: 'wv_1',
          work_id: 'wrk_fgfr',
          title: 'FGFR2/3 inhibitors',
          authors: ['María López'],
          ...version,
        } as WorkVersionForDetailsClient
      }
      versionNumber={1}
      doi={null}
      publishedArticleUrl={null}
    />,
  );
}

describe('SubmittedWorkCard', () => {
  it('shows the MyST accordion for a MyST package on the CDN', () => {
    const html = render({ contains: ['myst'], ...onCdn });
    expect(html).toContain('myst-accordion:wrk_fgfr/wv_1');
    expect(html).not.toContain('No files in this version');
  });

  it('shows both the files and the MyST accordion for a DOCX converted to MyST', () => {
    const html = render({ contains: ['files', 'myst'], ...onCdn, ...docx } as never);
    expect(html).toContain('1 files');
    expect(html).toContain('myst-accordion:wrk_fgfr/wv_1');
  });

  it('keeps the static line for a legacy MyST upload with no CDN location', () => {
    const html = render({ contains: [] });
    expect(html).toContain('Web Article package');
    expect(html).not.toContain('myst-accordion');
  });

  it('says there are no files for a version that holds something other than MyST', () => {
    expect(render({ contains: ['meca'] })).toContain('No files in this version');
  });

  it('names the work version as submitted by default', () => {
    expect(render({ contains: [] })).toContain('Submitted work · v1');
  });

  it('names the work version with the label it is given', () => {
    const html = renderToStaticMarkup(
      <SubmittedWorkCard
        workVersion={{ id: 'wv_1', work_id: 'wrk_fgfr', title: 'FGFR2/3 inhibitors' } as never}
        versionNumber={3}
        label="Work"
        doi={null}
        publishedArticleUrl={null}
      />,
    );
    expect(html).toContain('Work · v3');
    expect(html).not.toContain('Submitted work');
  });
});
