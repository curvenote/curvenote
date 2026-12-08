// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetPrismaClient = vi.fn();
const mockUserHasWorkScope = vi.fn();
const mockUuidSequence = vi.fn();
const mockDeleteFiles = vi.fn();

vi.mock('../../../../db.server.js', () => ({
  dangerouslyDeleteAllWorkVersionFiles: (...args: unknown[]) => mockDeleteFiles(...args),
}));

vi.mock('uuidv7', () => ({
  uuidv7: () => mockUuidSequence(),
}));

vi.mock('../../../../prisma.server.js', () => ({
  getPrismaClient: () => mockGetPrismaClient(),
}));

vi.mock('../../../../storage/index.js', () => ({
  StorageBackend: class MockStorageBackend {
    cdnFromKnownBucket() {
      return 'cdn://prv';
    }
  },
  KnownBuckets: { prv: 'prv', tmp: 'tmp', pub: 'pub' },
}));

vi.mock('../../../works/get.server.js', () => ({
  dbGetUserWorkRoles: vi.fn(async () => []),
}));

vi.mock('../../../../scopes.helpers.server.js', () => ({
  userHasWorkScope: (...args: unknown[]) => mockUserHasWorkScope(...args),
}));

import { isUuid } from '../../../../cdnKeys.js';
import {
  addedFilePaths,
  dbReturnUnsubmittedVersionToDraft,
  draftVersionRefusal,
  endDraftVersionIfEmpty,
  newVersionCdnKey,
  startDraftVersion,
} from './newVersion.server.js';

const DRAFT_ID = '0190c3a4-0000-7000-8000-00000000000a';
const V1_KEY = '0190c3a4-0000-7000-8000-0000000000b1';
const SITE = 'test-site';
const NO_PERMISSION = 'You do not have permission to add a version to this work';
const DRAFT_IN_PROGRESS =
  "You can't add files here, because this work has a new version with files in progress on its work page. You can still send the files below. To add files, finish that version on the work page, then choose Submit to a venue there again.";
const NEWER_VERSION =
  'This submission uses an older version of this work. You can send the files below, or start a new submission from the latest version to add files.';
const NO_LONGER_DRAFT = 'This submission is no longer a draft';
const DRAFT_CHANGED = 'This draft changed while you were saving. Reload the page and try again.';
const WORK_CHANGED = 'This work changed while you were saving. Reload the page and try again.';

const v1Files = {
  [`${V1_KEY}/paper.pdf`]: { path: `${V1_KEY}/paper.pdf`, name: 'paper.pdf', slot: 'manuscript' },
};

type Version = {
  id: string;
  work_id: string;
  draft: boolean;
  cdn_key: string;
  date_created: string;
  title: string | null;
  authors: string[];
  author_details: unknown[];
  metadata: Record<string, unknown>;
  occ: number;
};

const wang = { id: 'wang', name: 'Wang', email: 'wang@lab.example.edu', affiliations: ['aff1'] };
const zhu = { id: 'zhu', name: 'Zhu', corresponding: true, affiliations: ['aff1'] };
const harvard = { id: 'aff1', name: 'Harvard Medical School' };
const v1Myst = {
  title: 'A careful note-taking strategy',
  authors: [wang, zhu],
  affiliations: [harvard],
  license: 'CC0-1.0',
};

const v1: Version = {
  id: 'wv-1',
  work_id: 'work-1',
  draft: false,
  cdn_key: V1_KEY,
  date_created: '2026-01-01T00:00:00.000Z',
  title: 'A careful note-taking strategy',
  authors: ['Wang', 'Zhu'],
  author_details: [wang, zhu],
  metadata: { files: v1Files, checks: { enabled: ['x'] }, 'frontmatter.myst': v1Myst },
  occ: 3,
};

const ctx = { user: { id: 'user-1' } } as never;

const draft = {
  id: DRAFT_ID,
  work_version_id: 'wv-1',
  workId: 'work-1',
  workVersionDraft: false,
  workConfirmedVersions: 1,
} as never;

const RESERVED_KEY = newVersionCdnKey(draft);

type World = {
  draftOn: string;
  versions: Version[];
  status?: string;
  otherSubmissions?: string[];
  submissionsOn?: Record<string, number>;
  draftMetadata?: Record<string, unknown>;
};

type WorkFieldsWrite = {
  where: { id: string; occ: number };
  data: Pick<Version, 'title' | 'authors' | 'author_details' | 'metadata'>;
};

type ReturnToDraftQuery = {
  where: { id: string; submissionVersions: { some: { id: string; status: string } } };
  data: { draft: boolean };
};

function fakeDatabase(world: World) {
  const order: string[] = [];
  const versionById = (id: string) => world.versions.find((v) => v.id === id);
  const submissionsOn = (id: string) =>
    (world.draftOn === id ? 1 : 0) + (world.submissionsOn?.[id] ?? 0);
  const tx = {
    $executeRaw: vi.fn(async (sql: { values: unknown[] }) => {
      order.push(`lock ${sql.values[0]}`);
      return 1;
    }),
    submissionVersion: {
      findUnique: vi.fn(async () => {
        order.push('read draft');
        return {
          status: world.status ?? 'DRAFT',
          work_version_id: world.draftOn,
          work_version: { draft: versionById(world.draftOn)?.draft ?? false },
        };
      }),
      findFirst: vi.fn(async () => ({
        metadata: world.draftMetadata ?? { form: { template: 'f', version: 1 } },
        occ: 1,
      })),
      updateManyAndReturn: vi.fn(async (args: { data: { work_version_id: string } }) => {
        world.draftOn = args.data.work_version_id;
        return [{ id: DRAFT_ID }];
      }),
    },
    workVersion: {
      findMany: vi.fn(async (args: { where: { work_id: string; draft: boolean } }) =>
        world.versions
          .filter((v) => v.work_id === args.where.work_id && v.draft === args.where.draft)
          .map((v) => ({ ...v, _count: { submissionVersions: submissionsOn(v.id) } })),
      ),
      findUnique: vi.fn(async (args: { where: { id: string } }) => {
        const found = versionById(args.where.id);
        if (!found) {
          return null;
        }
        return {
          ...found,
          cdn: 'cdn://prv',
          submissionVersions: [
            ...(world.draftOn === found.id ? [{ id: DRAFT_ID }] : []),
            ...(world.otherSubmissions ?? []).map((id) => ({ id })),
          ],
        };
      }),
      updateMany: vi.fn(async (args: ReturnToDraftQuery) => {
        const { id, submissionVersions } = args.where;
        const pointedAt = world.draftOn === id && submissionVersions.some.id === DRAFT_ID;
        const status = world.status ?? 'DRAFT';
        const version = versionById(id);
        if (!version || !pointedAt || status !== submissionVersions.some.status) {
          return { count: 0 };
        }
        version.draft = args.data.draft;
        return { count: 1 };
      }),
      updateManyAndReturn: vi.fn(async ({ where, data }: WorkFieldsWrite) => {
        const version = versionById(where.id);
        if (!version || version.occ !== where.occ) {
          return [];
        }
        const { title, authors, author_details, metadata } = data;
        Object.assign(version, { title, authors, author_details, metadata, occ: version.occ + 1 });
        return [{ id: version.id }];
      }),
      deleteMany: vi.fn(async (args: { where: { id: string | { in: string[] } } }) => {
        const { id } = args.where;
        const ids = typeof id === 'string' ? [id] : id.in;
        const unused = ids.filter((one) => submissionsOn(one) === 0);
        const before = world.versions.length;
        world.versions = world.versions.filter((v) => !unused.includes(v.id));
        return { count: before - world.versions.length };
      }),
      findFirst: vi.fn(
        async (args: { where: { id?: string; draft?: boolean; work_id?: string } }) => {
          if (args.where.draft === false) {
            const confirmed = world.versions.filter((v) => !v.draft);
            confirmed.sort((a, b) => b.date_created.localeCompare(a.date_created));
            return confirmed[0] ?? null;
          }
          const found = versionById(args.where.id ?? '');
          if (!found || (args.where.work_id && found.work_id !== args.where.work_id)) {
            return null;
          }
          return found;
        },
      ),
    },
    work: {
      findUnique: vi.fn(async () => ({ contains: [] })),
      update: vi.fn(async (args: { data: { versions: { create: Version[] } } }) => {
        const created = args.data.versions.create[0];
        world.versions.push({ ...created, work_id: 'work-1' });
        return {};
      }),
    },
    object: {
      findUnique: vi.fn(async () => null),
      createMany: vi.fn(async () => ({ count: 0 })),
    },
    activity: { create: vi.fn(async () => ({ id: 'activity-1' })) },
  };
  const locks = new Map<string, Promise<void>>();
  async function transaction(fn: (client: unknown) => Promise<unknown>) {
    let release = () => {};
    const client = {
      ...tx,
      $executeRaw: async (sql: { values: unknown[] }) => {
        await tx.$executeRaw(sql);
        const key = String(sql.values[0]);
        const previous = locks.get(key) ?? Promise.resolve();
        const held = new Promise<void>((resolve) => {
          release = resolve;
        });
        locks.set(
          key,
          previous.then(() => held),
        );
        await previous;
        return 1;
      },
    };
    try {
      return await fn(client);
    } finally {
      release();
    }
  }
  const $transaction = vi.fn(transaction);
  mockGetPrismaClient.mockResolvedValue({ ...tx, $transaction });
  return { tx, order, $transaction };
}

function createdVersion(tx: ReturnType<typeof fakeDatabase>['tx']): Version {
  return tx.work.update.mock.calls[0][0].data.versions.create[0];
}

describe('startDraftVersion', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUserHasWorkScope.mockReturnValue(true);
    let counter = 0;
    mockUuidSequence.mockImplementation(() => {
      counter += 1;
      return `uuid-${counter}`;
    });
  });

  it("starts a draft version with version 1 files, stored under the draft's reserved key", async () => {
    const world = { draftOn: 'wv-1', versions: [{ ...v1 }] };
    const { tx } = fakeDatabase(world);

    const started = await startDraftVersion(ctx, draft, SITE);

    expect(started).toEqual({ ok: true });
    expect(world.draftOn).toBe('uuid-1');
    const created = createdVersion(tx);
    expect(created.draft).toBe(true);
    expect(created.metadata.files).toEqual(v1Files);
    expect(created.cdn_key).toBe(newVersionCdnKey(draft));
    expect(isUuid(created.cdn_key)).toBe(true);
  });

  it('marks the new version with the site it was started from', async () => {
    const { tx } = fakeDatabase({ draftOn: 'wv-1', versions: [{ ...v1 }] });

    await startDraftVersion(ctx, draft, SITE);

    expect(createdVersion(tx).metadata[SITE]).toEqual({ from: 'wv-1' });
  });

  it('clones on the transaction that holds the lock', async () => {
    const { $transaction } = fakeDatabase({ draftOn: 'wv-1', versions: [{ ...v1 }] });

    await startDraftVersion(ctx, draft, SITE);

    expect($transaction).toHaveBeenCalledTimes(1);
  });

  it('moves the draft submission to the new version', async () => {
    const world = { draftOn: 'wv-1', versions: [{ ...v1 }] };
    const { tx } = fakeDatabase(world);

    await startDraftVersion(ctx, draft, SITE);

    expect(world.draftOn).toBe('uuid-1');
    expect(tx.submissionVersion.updateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: DRAFT_ID, work_version_id: 'wv-1', status: 'DRAFT' }),
      }),
    );
  });

  it('takes the work lock before reading anything', async () => {
    const { tx, order } = fakeDatabase({ draftOn: 'wv-1', versions: [{ ...v1 }] });

    await startDraftVersion(ctx, draft, SITE);

    expect(order[0]).toBe('lock work-draft-version:work-1');
    const sql = tx.$executeRaw.mock.calls[0] as unknown as [
      { strings: string[]; values: unknown[] },
    ];
    expect(sql[0].strings.join('')).toContain('pg_advisory_xact_lock');
    expect(sql[0].values.join('')).toContain('work-1');
  });

  it('refuses a user who cannot update the work', async () => {
    const { tx } = fakeDatabase({ draftOn: 'wv-1', versions: [{ ...v1 }] });
    mockUserHasWorkScope.mockReturnValue(false);

    const started = await startDraftVersion(ctx, draft, SITE);

    expect(started).toEqual({ ok: false, message: NO_PERMISSION });
    expect(mockUserHasWorkScope).toHaveBeenCalledWith(expect.anything(), 'work:update', 'work-1');
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('keeps the draft on the version it already moved to', async () => {
    const v2 = { ...v1, id: 'wv-2', draft: true, cdn_key: RESERVED_KEY };
    const world = { draftOn: 'wv-2', versions: [{ ...v1 }, v2] };
    const { tx } = fakeDatabase(world);

    const started = await startDraftVersion(ctx, draft, SITE);

    expect(started).toEqual({ ok: true });
    expect(world.draftOn).toBe('wv-2');
    expect(tx.work.update).not.toHaveBeenCalled();
    expect(tx.submissionVersion.updateManyAndReturn).not.toHaveBeenCalled();
  });

  it("adopts a draft version a previous start left under the draft's reserved key for its source version", async () => {
    const leftover = { ...v1, id: 'wv-left', draft: true, cdn_key: RESERVED_KEY };
    const world = { draftOn: 'wv-1', versions: [{ ...v1 }, leftover] };
    const { tx } = fakeDatabase(world);

    const started = await startDraftVersion(ctx, draft, SITE);

    expect(started).toEqual({ ok: true });
    expect(tx.work.update).not.toHaveBeenCalled();
    expect(world.draftOn).toBe('wv-left');
  });

  it('refuses when the work has another draft version with files', async () => {
    const other = { ...v1, id: 'wv-other', draft: true, cdn_key: 'other-key' };
    const { tx } = fakeDatabase({ draftOn: 'wv-1', versions: [{ ...v1 }, other] });

    const started = await startDraftVersion(ctx, draft, SITE);

    expect(started).toEqual({ ok: false, message: DRAFT_IN_PROGRESS });
    expect(tx.work.update).not.toHaveBeenCalled();
  });

  it('replaces an empty draft version started on the work page with one holding version 1 files', async () => {
    const empty = { ...v1, id: 'wv-empty', draft: true, cdn_key: 'other-key', metadata: {} };
    const world = { draftOn: 'wv-1', versions: [{ ...v1 }, empty] };
    const { tx } = fakeDatabase(world);

    const started = await startDraftVersion(ctx, draft, SITE);

    expect(started).toEqual({ ok: true });
    expect(world.versions.map((v) => v.id)).toEqual(['wv-1', 'uuid-1']);
    expect(world.draftOn).toBe('uuid-1');
    expect(createdVersion(tx).metadata.files).toEqual(v1Files);
  });

  it('refuses when the empty draft version belongs to another submission', async () => {
    const empty = { ...v1, id: 'wv-empty', draft: true, cdn_key: 'other-key', metadata: {} };
    const world = {
      draftOn: 'wv-1',
      versions: [{ ...v1 }, empty],
      submissionsOn: { 'wv-empty': 1 },
    };
    const { tx } = fakeDatabase(world);

    const started = await startDraftVersion(ctx, draft, SITE);

    expect(started).toEqual({ ok: false, message: DRAFT_IN_PROGRESS });
    expect(world.versions.map((v) => v.id)).toEqual(['wv-1', 'wv-empty']);
    expect(tx.work.update).not.toHaveBeenCalled();
  });

  it('keeps an empty draft version started on the work page when a newer confirmed version exists', async () => {
    const v2 = { ...v1, id: 'wv-2', date_created: '2026-02-01T00:00:00.000Z' };
    const empty = { ...v1, id: 'wv-empty', draft: true, cdn_key: 'other-key', metadata: {} };
    const world = { draftOn: 'wv-1', versions: [{ ...v1 }, v2, empty] };
    fakeDatabase(world);

    const started = await startDraftVersion(ctx, draft, SITE);

    expect(started).toEqual({ ok: false, message: NEWER_VERSION });
    expect(world.versions.map((v) => v.id)).toEqual(['wv-1', 'wv-2', 'wv-empty']);
  });

  it('refuses when a newer confirmed version exists', async () => {
    const v2 = { ...v1, id: 'wv-2', date_created: '2026-02-01T00:00:00.000Z' };
    const { tx } = fakeDatabase({ draftOn: 'wv-1', versions: [{ ...v1 }, v2] });

    const started = await startDraftVersion(ctx, draft, SITE);

    expect(started).toEqual({ ok: false, message: NEWER_VERSION });
    expect(tx.work.update).not.toHaveBeenCalled();
  });

  it('starts nothing for a submission that is no longer a draft, and says so', async () => {
    const { tx } = fakeDatabase({ draftOn: 'wv-1', versions: [{ ...v1 }], status: 'PENDING' });

    const started = await startDraftVersion(ctx, draft, SITE);

    expect(started).toEqual({ ok: false, message: NO_LONGER_DRAFT });
    expect(tx.work.update).not.toHaveBeenCalled();
  });

  it('asks the author to reload when the draft changed before it could move', async () => {
    const { tx } = fakeDatabase({ draftOn: 'wv-1', versions: [{ ...v1 }] });
    tx.submissionVersion.updateManyAndReturn.mockResolvedValue([]);

    const started = await startDraftVersion(ctx, draft, SITE);

    expect(started).toEqual({ ok: false, message: DRAFT_CHANGED });
  });

  it("keeps the slot answers for version 1's files and asks to confirm the files again", async () => {
    const files = { [`${V1_KEY}/paper.pdf`]: { slot: 'manuscript', label: 'Main text' } };
    const accepted = { form: { template: 'f', version: 1, files: { certified: true, files } } };
    const { tx } = fakeDatabase({
      draftOn: 'wv-1',
      versions: [{ ...v1 }],
      draftMetadata: accepted,
    });

    await startDraftVersion(ctx, draft, SITE);

    const written = tx.submissionVersion.updateManyAndReturn.mock.calls[0][0] as unknown as {
      data: { metadata: { form: { files: unknown } } };
    };
    expect(written.data.metadata.form.files).toEqual({ certified: false, files });
  });

  it('takes a new key when it starts from a version a previous start confirmed', async () => {
    const v2 = {
      ...v1,
      id: 'wv-2',
      cdn_key: RESERVED_KEY,
      date_created: '2026-02-01T00:00:00.000Z',
    };
    const { tx } = fakeDatabase({ draftOn: 'wv-2', versions: [{ ...v1 }, v2] });

    const onV2 = {
      id: DRAFT_ID,
      work_version_id: 'wv-2',
      workId: 'work-1',
      workVersionDraft: false,
      workConfirmedVersions: 2,
    } as never;
    await startDraftVersion(ctx, onV2, SITE);

    expect(createdVersion(tx).cdn_key).not.toBe(RESERVED_KEY);
  });

  it('a second call waiting on the lock keeps the version the first one started', async () => {
    const world = { draftOn: 'wv-1', versions: [{ ...v1 }] };
    const { tx } = fakeDatabase(world);

    const [first, second] = await Promise.all([
      startDraftVersion(ctx, draft, SITE),
      startDraftVersion(ctx, draft, SITE),
    ]);

    expect(first).toEqual({ ok: true });
    expect(world.draftOn).toBe('uuid-1');
    expect(second).toEqual(first);
    expect(tx.work.update).toHaveBeenCalledTimes(1);
  });
});

describe('newVersionCdnKey', () => {
  it('gives the same key for the same draft and source version', () => {
    expect(newVersionCdnKey({ id: DRAFT_ID, work_version_id: 'wv-1' })).toBe(RESERVED_KEY);
  });

  it('gives a different key for a different source version', () => {
    expect(newVersionCdnKey({ id: DRAFT_ID, work_version_id: 'wv-2' })).not.toBe(RESERVED_KEY);
  });

  it('gives a different key for a different draft', () => {
    const otherDraft = '0190c3a4-0000-7000-8000-00000000000b';
    expect(newVersionCdnKey({ id: otherDraft, work_version_id: 'wv-1' })).not.toBe(RESERVED_KEY);
  });

  it('gives a uuid, the shape every storage key has', () => {
    expect(isUuid(RESERVED_KEY)).toBe(true);
  });
});

describe('draftVersionRefusal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('refuses nothing when the version is the latest and the work has no draft version', async () => {
    fakeDatabase({ draftOn: 'wv-1', versions: [{ ...v1 }] });

    expect(await draftVersionRefusal(draft)).toBeUndefined();
  });

  it('refuses when the work has another draft version with files', async () => {
    const other = { ...v1, id: 'wv-other', draft: true, cdn_key: 'other-key' };
    fakeDatabase({ draftOn: 'wv-1', versions: [{ ...v1 }, other] });

    expect(await draftVersionRefusal(draft)).toBe(DRAFT_IN_PROGRESS);
  });

  it('refuses nothing when the work has an empty draft version no submission uses, which a drop replaces', async () => {
    const empty = { ...v1, id: 'wv-empty', draft: true, cdn_key: 'other-key', metadata: {} };
    fakeDatabase({ draftOn: 'wv-1', versions: [{ ...v1 }, empty] });

    expect(await draftVersionRefusal(draft)).toBeUndefined();
  });

  it('refuses when a newer confirmed version exists', async () => {
    const v2 = { ...v1, id: 'wv-2', date_created: '2026-02-01T00:00:00.000Z' };
    fakeDatabase({ draftOn: 'wv-1', versions: [{ ...v1 }, v2] });

    expect(await draftVersionRefusal(draft)).toBe(NEWER_VERSION);
  });

  it("refuses nothing when a previous start left a version under the draft's reserved key for its source version, which a drop adopts", async () => {
    const leftover = { ...v1, id: 'wv-left', draft: true, cdn_key: RESERVED_KEY };
    const v2 = { ...v1, id: 'wv-2', date_created: '2026-02-01T00:00:00.000Z' };
    fakeDatabase({ draftOn: 'wv-1', versions: [{ ...v1 }, v2, leftover] });

    expect(await draftVersionRefusal(draft)).toBeUndefined();
  });
});

describe('addedFilePaths', () => {
  it('lists only the files stored under the version own key', () => {
    const metadata = {
      files: {
        ...v1Files,
        [`${DRAFT_ID}/figure.png`]: { path: `${DRAFT_ID}/figure.png`, name: 'figure.png' },
      },
    };

    expect(addedFilePaths({ cdn_key: DRAFT_ID, metadata })).toEqual([`${DRAFT_ID}/figure.png`]);
  });

  it('lists nothing for a version without a key', () => {
    expect(addedFilePaths({ cdn_key: null, metadata: { files: v1Files } })).toEqual([]);
  });

  it('does not take a sibling key that only starts the same', () => {
    const metadata = { files: { x: { path: `${DRAFT_ID}x/figure.png` } } };

    expect(addedFilePaths({ cdn_key: DRAFT_ID, metadata })).toEqual([]);
  });
});

describe('endDraftVersionIfEmpty', () => {
  const newVersionDraft = {
    id: DRAFT_ID,
    work_version_id: 'wv-2',
    workId: 'work-1',
    workVersionDraft: true,
    workConfirmedVersions: 1,
  } as never;
  const marker = { [SITE]: { from: 'wv-1' } };
  const addedPath = `${DRAFT_ID}/figure.png`;
  const added = { [addedPath]: { path: addedPath, name: 'figure.png' } };

  function v2(files: Record<string, unknown>, extra: Record<string, unknown> = marker): Version {
    return {
      ...v1,
      id: 'wv-2',
      draft: true,
      cdn_key: DRAFT_ID,
      metadata: { files: { ...v1Files, ...files }, 'frontmatter.myst': v1Myst, ...extra },
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps the version while one added file is left', async () => {
    const world = { draftOn: 'wv-2', versions: [{ ...v1 }, v2(added)] };
    const { tx } = fakeDatabase(world);

    const ended = await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    expect(ended).toEqual({ ok: true, ended: false });
    expect(world.draftOn).toBe('wv-2');
    expect(tx.workVersion.deleteMany).not.toHaveBeenCalled();
    expect(mockDeleteFiles).not.toHaveBeenCalled();
  });

  function answered(files: Record<string, unknown>): Version {
    const version = v2({}, marker);
    return {
      ...version,
      title: 'A careful note-taking strategy in the gut',
      metadata: {
        files,
        ...marker,
        'frontmatter.myst': {
          ...v1Myst,
          title: 'A careful note-taking strategy in the gut',
          license: 'CC-BY-4.0',
          funding: [{ statement: 'NSF OCE-2215' }],
          parts: { abstract: ['Notes matter.'], competing_interests: ['None declared.'] },
        },
      },
    };
  }

  it('carries the Checks answers given on the new version over to the finished one', async () => {
    const world = { draftOn: 'wv-2', versions: [{ ...v1 }, answered({})] };
    fakeDatabase(world);

    const ended = await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    expect(ended).toEqual({ ok: true, ended: true });
    const finished = world.versions.find((v) => v.id === 'wv-1');
    expect(finished?.title).toBe('A careful note-taking strategy in the gut');
    expect(finished?.metadata['frontmatter.myst']).toEqual(
      expect.objectContaining({
        title: 'A careful note-taking strategy in the gut',
        license: 'CC-BY-4.0',
        funding: [{ statement: 'NSF OCE-2215' }],
        parts: { abstract: ['Notes matter.'], competing_interests: ['None declared.'] },
      }),
    );
  });

  it("leaves the finished version's files, checks and lack of a start marker as they were", async () => {
    const world = { draftOn: 'wv-2', versions: [{ ...v1 }, answered({})] };
    fakeDatabase(world);

    await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    const finished = world.versions.find((v) => v.id === 'wv-1');
    expect(finished?.metadata.files).toEqual(v1Files);
    expect(finished?.metadata.checks).toEqual({ enabled: ['x'] });
    expect(finished?.metadata).not.toHaveProperty(SITE);
  });

  it("carries the authors and the corresponding author's phone given on the new version", async () => {
    const zhuAnswered = { ...zhu, email: 'zhu@lab.example.edu', phone: '+1 617 555 0100' };
    const version = v2({});
    const world = {
      draftOn: 'wv-2',
      versions: [{ ...v1 }, { ...version, author_details: [wang, zhuAnswered] }],
    };
    fakeDatabase(world);

    await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    const finished = world.versions.find((v) => v.id === 'wv-1');
    expect(finished?.author_details).toEqual([
      expect.objectContaining({ id: 'wang', email: 'wang@lab.example.edu' }),
      expect.objectContaining({
        id: 'zhu',
        email: 'zhu@lab.example.edu',
        phone: '+1 617 555 0100',
      }),
    ]);
  });

  it('carries a funder and award given on the new version', async () => {
    const award = { id: 'OCE-2215', sources: [{ name: 'NSF' }] };
    const version = v2({});
    const myst = { ...v1Myst, funding: [{ awards: [award] }] };
    const world = {
      draftOn: 'wv-2',
      versions: [
        { ...v1 },
        { ...version, metadata: { ...version.metadata, 'frontmatter.myst': myst } },
      ],
    };
    fakeDatabase(world);

    await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    const finished = world.versions.find((v) => v.id === 'wv-1');
    expect(finished?.metadata['frontmatter.myst']).toEqual(
      expect.objectContaining({ funding: [{ awards: [award] }] }),
    );
  });

  it('empties on the finished version a field emptied on the new version', async () => {
    const { license, ...withoutLicense } = v1Myst;
    const version = v2({});
    const world = {
      draftOn: 'wv-2',
      versions: [
        { ...v1 },
        { ...version, metadata: { ...version.metadata, 'frontmatter.myst': withoutLicense } },
      ],
    };
    fakeDatabase(world);

    await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    expect(license).toBe('CC0-1.0');
    const finished = world.versions.find((v) => v.id === 'wv-1');
    expect(finished?.metadata['frontmatter.myst']).toEqual(withoutLicense);
  });

  it('writes nothing onto the finished version when the new version has no other answers', async () => {
    const world = { draftOn: 'wv-2', versions: [{ ...v1 }, v2({})] };
    const { tx } = fakeDatabase(world);

    await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    expect(tx.workVersion.updateManyAndReturn).not.toHaveBeenCalled();
  });

  it('writes nothing onto the finished version after a start and an end with no answers between', async () => {
    mockUserHasWorkScope.mockReturnValue(true);
    mockUuidSequence.mockReturnValue('uuid-1');
    const world = { draftOn: 'wv-1', versions: [{ ...v1 }] };
    const { tx } = fakeDatabase(world);
    await startDraftVersion(ctx, draft, SITE);
    const started = { ...(newVersionDraft as object), work_version_id: 'uuid-1' } as never;

    const ended = await endDraftVersionIfEmpty(ctx, started, SITE);

    expect(ended).toEqual({ ok: true, ended: true });
    expect(tx.workVersion.updateManyAndReturn).not.toHaveBeenCalled();
    expect(world.versions).toEqual([v1]);
  });

  it('carries nothing while one added file is left', async () => {
    const world = { draftOn: 'wv-2', versions: [{ ...v1 }, answered(added)] };
    const { tx } = fakeDatabase(world);

    const ended = await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    expect(ended).toEqual({ ok: true, ended: false });
    expect(tx.workVersion.updateManyAndReturn).not.toHaveBeenCalled();
    expect(world.versions.find((v) => v.id === 'wv-1')?.title).toBe(v1.title);
  });

  it('moves the draft back, deletes the version row and its folder when nothing is added', async () => {
    const world = { draftOn: 'wv-2', versions: [{ ...v1 }, v2({})] };
    const { tx } = fakeDatabase(world);

    const ended = await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    expect(ended).toEqual({ ok: true, ended: true });
    expect(world.draftOn).toBe('wv-1');
    expect(world.versions.map((v) => v.id)).toEqual(['wv-1']);
    expect(tx.workVersion.deleteMany).toHaveBeenCalledWith({
      where: { id: 'wv-2', submissionVersions: { none: {} } },
    });
    expect(mockDeleteFiles).toHaveBeenCalledTimes(1);
    const deleted = mockDeleteFiles.mock.calls[0][1] as { cdn_key: string }[];
    expect(deleted.map((v) => v.cdn_key)).toEqual([DRAFT_ID]);
  });

  it('does nothing when the draft is not on a new version lane', async () => {
    const world = { draftOn: 'wv-1', versions: [{ ...v1 }] };
    const { $transaction } = fakeDatabase(world);

    const ended = await endDraftVersionIfEmpty(ctx, draft, SITE);

    expect(ended).toEqual({ ok: true, ended: false });
    expect($transaction).not.toHaveBeenCalled();
  });

  it('does nothing when the version has no marker of where it started from', async () => {
    const world = { draftOn: 'wv-2', versions: [{ ...v1 }, v2({}, {})] };
    fakeDatabase(world);

    const ended = await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    expect(ended).toEqual({ ok: true, ended: false });
    expect(world.draftOn).toBe('wv-2');
    expect(mockDeleteFiles).not.toHaveBeenCalled();
  });

  it('does nothing when the draft already moved back to a finished version', async () => {
    const world = { draftOn: 'wv-1', versions: [{ ...v1 }] };
    const { tx } = fakeDatabase(world);

    const ended = await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    expect(ended).toEqual({ ok: true, ended: false });
    expect(tx.workVersion.deleteMany).not.toHaveBeenCalled();
    expect(mockDeleteFiles).not.toHaveBeenCalled();
  });

  it('keeps a version another submission points at', async () => {
    const world = {
      draftOn: 'wv-2',
      versions: [{ ...v1 }, v2({})],
      otherSubmissions: ['other-submission'],
    };
    fakeDatabase(world);

    const ended = await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    expect(ended).toEqual({ ok: true, ended: false });
    expect(world.draftOn).toBe('wv-2');
    expect(mockDeleteFiles).not.toHaveBeenCalled();
  });

  it.each([
    ['a version of another work', [{ ...v1, id: 'wv-other-work', work_id: 'work-2' }]],
    ['no version at all', []],
  ])('does nothing when the marker points at %s', async (_, others) => {
    const world = {
      draftOn: 'wv-2',
      versions: [{ ...v1 }, ...others, v2({}, { [SITE]: { from: 'wv-other-work' } })],
    };
    const { tx } = fakeDatabase(world);

    const ended = await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    expect(ended).toEqual({ ok: true, ended: false });
    expect(world.draftOn).toBe('wv-2');
    expect(tx.submissionVersion.updateManyAndReturn).not.toHaveBeenCalled();
    expect(tx.workVersion.deleteMany).not.toHaveBeenCalled();
    expect(mockDeleteFiles).not.toHaveBeenCalled();
  });

  it('ends nothing for a submission that is no longer a draft, and says so', async () => {
    const world = { draftOn: 'wv-2', versions: [{ ...v1 }, v2({})], status: 'PENDING' };
    const { tx } = fakeDatabase(world);

    const ended = await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    expect(ended).toEqual({ ok: false, message: NO_LONGER_DRAFT });
    expect(tx.workVersion.deleteMany).not.toHaveBeenCalled();
    expect(mockDeleteFiles).not.toHaveBeenCalled();
  });

  it('asks the author to reload when the draft changed before it could move back', async () => {
    const world = { draftOn: 'wv-2', versions: [{ ...v1 }, v2({})] };
    const { tx } = fakeDatabase(world);
    tx.submissionVersion.updateManyAndReturn.mockResolvedValue([]);

    const ended = await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    expect(ended).toEqual({ ok: false, message: DRAFT_CHANGED });
    expect(mockDeleteFiles).not.toHaveBeenCalled();
  });

  it('asks the author to reload when the finished version keeps changing under the carry', async () => {
    const world = { draftOn: 'wv-2', versions: [{ ...v1 }, { ...v2({}), title: 'A new title' }] };
    const { tx } = fakeDatabase(world);
    tx.workVersion.updateManyAndReturn.mockResolvedValue([]);

    const ended = await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    expect(ended).toEqual({ ok: false, message: WORK_CHANGED });
    expect(world.draftOn).toBe('wv-2');
    expect(mockDeleteFiles).not.toHaveBeenCalled();
  });

  it('takes the work lock before reading', async () => {
    const world = { draftOn: 'wv-2', versions: [{ ...v1 }, v2({})] };
    const { order } = fakeDatabase(world);

    await endDraftVersionIfEmpty(ctx, newVersionDraft, SITE);

    expect(order[0]).toBe('lock work-draft-version:work-1');
  });
});

describe('dbReturnUnsubmittedVersionToDraft', () => {
  const confirmedV2 = { ...v1, id: 'wv-2', cdn_key: RESERVED_KEY };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('puts the version back to a draft while the submission on it is still a draft', async () => {
    const world = { draftOn: 'wv-2', versions: [{ ...v1 }, { ...confirmedV2 }] };
    fakeDatabase(world);

    const returned = await dbReturnUnsubmittedVersionToDraft('wv-2', DRAFT_ID);

    expect(returned).toBe(true);
    expect(world.versions.find((v) => v.id === 'wv-2')?.draft).toBe(true);
  });

  it('keeps the version confirmed once the submission was sent', async () => {
    const world = {
      draftOn: 'wv-2',
      versions: [{ ...v1 }, { ...confirmedV2 }],
      status: 'PENDING',
    };
    fakeDatabase(world);

    const returned = await dbReturnUnsubmittedVersionToDraft('wv-2', DRAFT_ID);

    expect(returned).toBe(false);
    expect(world.versions.find((v) => v.id === 'wv-2')?.draft).toBe(false);
  });

  it('keeps a version the submission no longer points at confirmed', async () => {
    const world = { draftOn: 'wv-1', versions: [{ ...v1 }, { ...confirmedV2 }] };
    fakeDatabase(world);

    const returned = await dbReturnUnsubmittedVersionToDraft('wv-2', DRAFT_ID);

    expect(returned).toBe(false);
    expect(world.versions.find((v) => v.id === 'wv-2')?.draft).toBe(false);
  });
});
