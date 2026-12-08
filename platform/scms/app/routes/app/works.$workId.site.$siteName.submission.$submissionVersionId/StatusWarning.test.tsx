/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { StatusWarning, type StatusWarningProps } from './StatusWarning';

const request = {
  title: 'The journal requested changes',
  label: 'Changes requested',
  requestedAt: '2026-11-25T10:00:00.000Z',
  note: 'Add the ethics statement.',
};
const nextStep: StatusWarningProps['nextStep'] = {
  kind: 'act',
  title: 'Send the journal a new version',
  message: 'Create a new version with the changes, then submit it again.',
  action: <button type="button">Create new version</button>,
};

function render(props: Partial<StatusWarningProps> = {}) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <StatusWarning {...request} nextStep={nextStep} {...props} />
    </MemoryRouter>,
  );
}

describe('StatusWarning', () => {
  it('shows who asked, when, and their note as a comment', () => {
    const html = render();

    expect(html).toContain('The journal requested changes');
    expect(html).toContain('Nov 25, 2026');
    expect(html).toContain('Changes requested');
    expect(html).toContain('Add the ethics statement.');
  });

  it('leaves out the status label when it is already the heading', () => {
    const html = render({ title: 'Changes requested' });

    expect(html.match(/Changes requested/g)).toHaveLength(1);
  });

  it('shows only the comment header when the status change has no note', () => {
    const html = render({ note: null });

    expect(html).toContain('The journal requested changes');
    expect(html).not.toContain('Add the ethics statement.');
  });

  it('says what to do next, with its action', () => {
    const html = render();

    expect(html).toContain('Send the journal a new version');
    expect(html).toContain('Create a new version with the changes, then submit it again.');
    expect(html).toContain('Create new version</button>');
  });

  it('points to the version sent after this one instead of asking for it again', () => {
    const html = render({
      nextStep: {
        kind: 'sent',
        versionNumber: 2,
        sentAt: '2026-11-26T09:00:00.000Z',
        href: '/app/works/w1/site/journal/submission/sv2',
      },
    });

    expect(html).toContain('You sent version 2');
    expect(html).toContain('Nov 26, 2026');
    expect(html).toContain('href="/app/works/w1/site/journal/submission/sv2"');
    expect(html).not.toContain('Create a new version with the changes');
  });
});
