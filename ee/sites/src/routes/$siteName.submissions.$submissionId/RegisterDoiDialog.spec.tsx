// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ui } from '@curvenote/scms-core';

vi.mock('react-router', () => ({
  Link: ({ children }: { children?: ReactNode }) => <a>{children}</a>,
  useFetcher: () => ({
    state: 'idle',
    data: undefined,
    Form: ({ children }: { children?: ReactNode }) => <form>{children}</form>,
  }),
  useLocation: () => ({ pathname: '/app/sites/microscopy/submissions/s1', search: '', hash: '' }),
}));

import type { DepositSummary } from '../../backend/deposit/types.js';
import type { RegistrableDoiReadiness } from './RegisterDoi.utils.js';
import { RegisterDoiForm } from './RegisterDoiDialog.js';

function render(readiness: RegistrableDoiReadiness) {
  return renderToStaticMarkup(
    <ui.Dialog open>
      <RegisterDoiForm readiness={readiness} siteTitle="OpenNotes Journal" resolvesTo="the work" />
    </ui.Dialog>,
  );
}

const summary: DepositSummary = {
  contentType: 'PREPRINT',
  title: 'A paper',
  date: '2026-10-01',
  authors: [],
  hasAbstract: false,
  citationCount: 0,
};

const unknownAuthor = { name: 'Count All Pebbles', type: null, decidedBy: null } as const;

function registerIsDisabled(html: string): boolean {
  const button = html.slice(html.lastIndexOf('<button'));
  return / disabled=""/.test(button.slice(0, button.indexOf('>')));
}

describe('RegisterDoiForm', () => {
  it('keeps Register disabled while an author needs a person or organization answer', () => {
    const html = render({
      kind: 'ready',
      prefix: '10.62329',
      warnings: [],
      summary: { ...summary, authors: [unknownAuthor] },
    });
    expect(html).toContain('Count All Pebbles');
    expect(registerIsDisabled(html)).toBe(true);
    expect(html).toContain('1 author to answer');
    expect(html).not.toContain('name="author_types"');
    expect(html).not.toContain('All required information is available.');
  });

  it('enables Register when every author is settled', () => {
    const html = render({
      kind: 'ready',
      prefix: '10.62329',
      warnings: [],
      summary: {
        ...summary,
        authors: [{ name: 'n.orth', type: 'ORGANIZATION', decidedBy: 'site' }],
      },
    });
    expect(registerIsDisabled(html)).toBe(false);
    expect(html).not.toContain('to answer');
    expect(html).toContain('All required information is available.');
  });

  it('leaves a name-split warning out of the alert above, since its author row shows the split', () => {
    const html = render({
      kind: 'ready',
      prefix: '10.62329',
      warnings: [
        {
          severity: 'warning',
          code: 'author_name_unparsed',
          message:
            'Name of "Rowan Ellis" was split on its last space; check given and family names.',
          path: 'authors[0]',
        },
      ],
      summary: {
        ...summary,
        authors: [
          {
            name: 'Rowan Ellis',
            type: 'PERSON',
            decidedBy: 'similar',
            savedAs: 'Rowan Elis',
            nameSplit: { given: 'Rowan', family: 'Ellis' },
          },
        ],
      },
    });
    expect(html).not.toContain('was split on its last space');
  });

  it('sends the type the admin reviewed for a kind that has one', () => {
    const html = render({ kind: 'ready', prefix: '10.62329', warnings: [], summary });
    expect(html).toContain('name="expected_content_type" value="PREPRINT"');
    expect(html).not.toContain('name="content_type"');
  });

  it('sends only the chosen type when the kind is turned on', () => {
    const html = render({
      kind: 'enable_kind',
      kindTitle: 'Post',
      options: [
        {
          contentType: 'PREPRINT',
          readiness: { kind: 'ready', prefix: '10.62329', warnings: [], summary },
        },
      ],
    });
    expect(html).toContain('name="content_type" value="PREPRINT"');
    expect(html).not.toContain('expected_content_type');
  });
});
