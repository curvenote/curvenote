// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SITE_DOI_CONFIG_MODE, SITE_DOI_CONFIG_STATUS } from '@curvenote/scms-core';

vi.mock('react-router', () => ({
  useFetcher: () => ({
    state: 'idle',
    data: undefined,
    Form: ({ children }: { children?: ReactNode }) => <form>{children}</form>,
  }),
}));

import { DoiRoleAdminCard } from './DoiRoleAdminCard.js';

const config = {
  mode: SITE_DOI_CONFIG_MODE.CUSTOM_PREFIX,
  prefix: '10.5555',
  prefix_owner: 'Society of America, Inc.',
  role: null,
  status: SITE_DOI_CONFIG_STATUS.PENDING_ROLE,
  occ: 1,
};

describe('DoiRoleAdminCard', () => {
  it('shows the prefix owner on its own line instead of inside the instructions', () => {
    const html = renderToStaticMarkup(<DoiRoleAdminCard config={config} />);
    expect(html).toContain(
      'Prefix owner at Crossref: <span class="font-medium">Society of America, Inc.</span></p>',
    );
    expect(html).toContain('matches the prefix owner at Crossref.');
  });
});
