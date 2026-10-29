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

describe('RegisterDoiForm', () => {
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
