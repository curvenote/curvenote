// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ISession } from 'myst-cli';
import { CheckStatus } from '@curvenote/check-definitions';
import type { CheckResult } from '@curvenote/check-definitions';
import { linksResolve } from './links.js';

const DEAD = 'https://example.com/dead';
const IGNORED = 'https://example.com/ignored';

const mocks = vi.hoisted(() => ({
  checkLink: vi.fn(),
  errorRules: [] as { id: string; key: string; severity: string }[],
}));

vi.mock('myst-cli', () => ({
  loadProjectFromDisk: vi.fn(async () => ({ file: 'index.md' })),
  selectFile: vi.fn(() => ({
    mdast: {
      type: 'root',
      children: [
        { type: 'link', url: DEAD, children: [] },
        { type: 'link', url: IGNORED, children: [] },
      ],
    },
  })),
  selectors: {
    selectCurrentProjectConfig: vi.fn(() => ({ error_rules: mocks.errorRules })),
  },
  checkLink: mocks.checkLink,
}));

const session = { store: { getState: () => ({}) } } as unknown as ISession;

beforeEach(() => {
  mocks.checkLink.mockResolvedValue({ ok: false, status: 404, statusText: 'Not Found' });
  mocks.errorRules = [{ id: 'links-resolve', key: IGNORED, severity: 'ignore' }];
});

describe('linksResolve', () => {
  it('leaves optional unset on a failed link that is not ignored', async () => {
    const results = (await linksResolve.validate(session, {
      id: 'links-resolve',
    })) as CheckResult[];
    const dead = results.find(({ message }) => message?.startsWith(DEAD));
    expect(dead?.status).toBe(CheckStatus.fail);
    expect(dead).not.toHaveProperty('optional');
  });

  it('marks a failed link optional when an error rule ignores it', async () => {
    const results = (await linksResolve.validate(session, {
      id: 'links-resolve',
    })) as CheckResult[];
    const ignored = results.find(({ message }) => message?.startsWith(IGNORED));
    expect(ignored?.status).toBe(CheckStatus.fail);
    expect(ignored?.optional).toBe(true);
  });
});
