import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SubmissionsListItemDTO, SubmissionVersionSummaryDTO } from '@curvenote/common';
import type { ISession } from '../session/types.js';
import { getFromJournals } from '../utils/api.js';
import { list } from './list.js';

vi.mock('../utils/api.js', () => ({
  getFromJournals: vi.fn(),
}));

const ANSI = /\x1b\[[0-9;]*m/g;

function version(status: string): SubmissionVersionSummaryDTO {
  return {
    id: 'v1',
    date_created: '2026-10-01T10:00:00.000Z',
    status,
    submitted_by: { id: 'u1', name: 'Ada Lovelace' },
    work_id: 'w1',
    work_version_id: 'wv1',
  };
}

function item(overrides: Partial<SubmissionsListItemDTO>): SubmissionsListItemDTO {
  return {
    id: 's1',
    date_created: '2026-09-30T10:00:00.000Z',
    kind: { id: 'k1', name: 'Article', content: {}, default: true },
    collection: { id: 'c1', name: 'proceedings', slug: 'proceedings', content: {}, open: true },
    slug: 'my-paper',
    submitted_by: { id: 'u1', name: 'Ada Lovelace' },
    site_name: 'scipy',
    title: 'My paper',
    authors: [],
    status: 'PENDING',
    version_id: 'v1',
    active_version: version('PENDING'),
    num_versions: 2,
    last_activity: { date: '2026-10-02T10:00:00.000Z', by: { id: 'u1', name: 'Ada Lovelace' } },
    links: {},
    ...overrides,
  } as SubmissionsListItemDTO;
}

async function output(submission: SubmissionsListItemDTO) {
  const lines: string[] = [];
  const info = (line: string) => lines.push(line);
  const session = { isAnon: false, log: { info, error: vi.fn() } } as unknown as ISession;
  vi.mocked(getFromJournals).mockResolvedValueOnce({ items: [submission], links: { self: '' } });
  await list(session, {});
  return lines.join('\n').replace(ANSI, '');
}

function session() {
  const lines: string[] = [];
  const log = { info: (line: string) => lines.push(line), error: vi.fn() };
  return {
    session: { isAnon: false, log } as unknown as ISession,
    log,
    text: () => lines.join('\n').replace(ANSI, ''),
  };
}

describe('list', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('prints the kind name and the active version status', async () => {
    const text = await output(item({}));
    expect(text).toContain('Submitted as a Article to scipy');
    expect(text).toMatch(/Active Version Status\s+PENDING/);
    expect(text).toMatch(/Num Versions\s+2/);
    expect(text).toMatch(/Published\?\s+No/);
    expect(text).not.toContain('Publication Date');
    expect(text).not.toContain('[object Object]');
    expect(text).not.toContain('undefined');
  });

  it('prints the publication rows when a version is published', async () => {
    const text = await output(
      item({
        status: 'PUBLISHED',
        date_published: '2026-10-05',
        published_version: version('PUBLISHED'),
      }),
    );
    expect(text).toMatch(/Published\?\s+Yes/);
    expect(text).toMatch(/Publication Date\s+05 Oct, 2026\s*$/m);
    expect(text).toMatch(/Published Version Submitted\s+\d{2} \w{3}, \d{4}/);
    expect(text).toMatch(/Active Version Status\s+PUBLISHED/);
    expect(text).not.toContain('undefined');
  });

  it('leaves out the publication date when the submission has none', async () => {
    const text = await output(
      item({ status: 'PUBLISHED', published_version: version('PUBLISHED') }),
    );
    expect(text).toMatch(/Published\?\s+Yes/);
    expect(text).not.toContain('Publication Date');
    expect(text).toMatch(/Published Version Submitted\s+\d{2} \w{3}, \d{4}/);
  });
});

describe('list --venue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('checks the venue, then asks the server for its submissions only', async () => {
    const { session: s, text } = session();
    vi.mocked(getFromJournals)
      .mockResolvedValueOnce({ name: 'scipy' })
      .mockResolvedValueOnce({ items: [], links: { self: '' } });
    await list(s, { venue: 'scipy' });
    expect(vi.mocked(getFromJournals).mock.calls.map(([, path]) => path)).toEqual([
      '/sites/scipy',
      '/my/submissions/?site=scipy',
    ]);
    expect(text()).toContain('You have made 0 submissions to "scipy".');
  });

  it('URL-encodes the venue in the list request', async () => {
    const { session: s } = session();
    vi.mocked(getFromJournals)
      .mockResolvedValueOnce({ name: 'a&b' })
      .mockResolvedValueOnce({ items: [], links: { self: '' } });
    await list(s, { venue: 'a&b' });
    expect(getFromJournals).toHaveBeenLastCalledWith(s, '/my/submissions/?site=a%26b');
  });

  it('reports an unknown venue and makes no list request', async () => {
    const { session: s, log } = session();
    vi.mocked(getFromJournals).mockRejectedValueOnce(new Error('404'));
    vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('exit');
    });
    await expect(list(s, { venue: 'nope' })).rejects.toThrow('exit');
    expect(process.exit).toHaveBeenCalledWith(1);
    expect(log.error.mock.calls[0][0].replace(ANSI, '')).toContain('venue "nope" not found.');
    expect(getFromJournals).toHaveBeenCalledTimes(1);
    expect(getFromJournals).toHaveBeenCalledWith(s, '/sites/nope');
  });

  it('lists every submission without a site filter when no venue is given', async () => {
    const { session: s, text } = session();
    vi.mocked(getFromJournals).mockResolvedValueOnce({ items: [], links: { self: '' } });
    await list(s, {});
    expect(getFromJournals).toHaveBeenCalledTimes(1);
    expect(getFromJournals).toHaveBeenCalledWith(s, '/my/submissions/');
    expect(text()).toContain('You have no submissions.');
  });
});
