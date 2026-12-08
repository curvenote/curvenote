/* eslint-disable import/no-extraneous-dependencies */
/**
 * The browser upload's last step (`intent=complete`, `completedFiles` in the
 * form) copies the caller's staged object (`<user id>/<md5>` in the hashstore) to the path the form
 * names. Every path must be a file under the work version's own `cdn_key` (or, for the site
 * website upload, under the site's own `static/site/<site name>/` folder), checked as the API
 * commit checks a path (`commitDestination`), and `md5` must be a hex digest. Anything else is a
 * 400 before any file is copied or any metadata written.
 *
 * Callers, and the path each sends (built in the browser):
 * - core upload route `works.$workId.upload.$workVersionId` (and the submission page and the
 *   Proofig integrity dialog, which post to it): `WorkFileUpload` → `<cdn_key>/<slug or slot>/<name>`,
 *   slots `manuscript`, `other`
 * - extension upload wizards: `WorkFileUpload` → `<cdn_key>/files/<name>`
 * - PMC (an extension's `uploads.server.ts`): `WorkFileUpload slug="pmc"` → `<cdn_key>/pmc/<name>`
 * - site website `$siteName.website`: `FileDropzone folder="static/site/<site name>"` →
 *   `static/site/<site name>/<md5>/<name>`
 *
 * Real StorageBackend and File; only the storage provider (records calls), the OCC metadata
 * writers and the database lookup of the version are faked. No token is verified here (the
 * routes authorize before they call these functions).
 */
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { Readable } from 'stream';

const calls = vi.hoisted(() => ({
  copies: [] as string[],
  exists: [] as string[],
  signed: [] as string[],
  meta: [] as unknown[],
  deleted: [] as string[],
  stored: new Map<string, Record<string, unknown>>(),
  /** Per-key count of getMetadata calls that throw (a transient storage failure). */
  metaErrors: new Map<string, number>(),
  versions: new Map<string, { id: string; work_id: string; cdn_key: string | null }>(),
}));

vi.mock('../../src/modules/storage/factory.server.js', () => ({
  resolveStorageConfig: () => ({ provider: 'fake' }),
  createStorageProvider: () => ({
    type: 'fake',
    ensureBucket: () => undefined,
    exists: async (bucket: string, key: string) => {
      calls.exists.push(`${bucket}:${key}`);
      return true;
    },
    signUploadUrl: async (bucket: string, key: string) => {
      calls.signed.push(`${bucket}:${key}`);
      return { url: `https://upload.test/${key}`, protocol: 'put' };
    },
    copy: async (fb: string, fk: string, tb: string, tk: string) => {
      calls.copies.push(`${fb}:${fk} -> ${tb}:${tk}`);
      // A real copy preserves the object's metadata: the destination reads back what the
      // source held (the `.pending-` intermediate verifiedStagedCopy copies through)
      const stored = calls.stored.get(`${fb}:${fk}`);
      if (stored) calls.stored.set(`${tb}:${tk}`, { ...stored, bucket: tb, name: tk });
    },
    getMetadata: async (bucket: string, key: string) => {
      const errorsLeft = calls.metaErrors.get(`${bucket}:${key}`) ?? 0;
      if (errorsLeft > 0) {
        calls.metaErrors.set(`${bucket}:${key}`, errorsLeft - 1);
        throw new Error('ECONNRESET');
      }
      // The staged object carries the metadata the upload declared: size 10, etag = its md5.
      // `calls.stored` overrides it per key for the mismatch cases.
      return (
        (calls.stored.get(`${bucket}:${key}`) as never) ?? {
          name: key,
          size: 10,
          etag: '0123456789abcdef0123456789abcdef',
          md5Hash: '',
          contentType: '',
          bucket,
          metadata: {},
        }
      );
    },
    delete: async (bucket: string, key: string) => {
      calls.deleted.push(`${bucket}:${key}`);
    },
    createReadStream: async () => Readable.from([Buffer.alloc(0)]),
    setMetadata: async (bucket: string, key: string, md: Record<string, unknown>) => {
      const stored = calls.stored.get(`${bucket}:${key}`);
      if (stored) calls.stored.set(`${bucket}:${key}`, { ...stored, ...md });
      return stored;
    },
  }),
}));
vi.mock('../../src/backend/occ.server.js', () => ({
  safeWorkVersionJsonUpdate: async (_id: string, fn: (m: unknown) => unknown) =>
    calls.meta.push(fn({})),
  safeSiteDataUpdate: async (_id: string, fn: (m: unknown) => unknown) => calls.meta.push(fn({})),
}));
vi.mock('../../src/backend/prisma.server.js', () => ({
  getPrismaClient: vi.fn(async () => ({
    workVersion: {
      findUnique: vi.fn(
        async ({ where }: { where: { id: string } }) => calls.versions.get(where.id) ?? null,
      ),
      findFirst: vi.fn(
        async ({ where }: { where: { id: string } }) => calls.versions.get(where.id) ?? null,
      ),
    },
  })),
}));

import {
  workVersionUploadsComplete,
  siteUploadsComplete,
} from '../../src/backend/uploads/complete.server.js';
import { uploadsStage } from '../../src/backend/uploads/stage.server.js';
import { makeUser, routeCtx } from '../../src/testing/index.js';

const VICTIM = '0190c3a4-0000-7000-8000-00000000000a';
const MINE = '0190c3a4-0000-7000-8000-0000000000bb';
const MD5 = '0123456789abcdef0123456789abcdef';
const PRV = 'https://prv.cdn.test/';

function makeCtx() {
  return {
    ...routeCtx({
      user: makeUser({ id: 'bob' }),
      work: { id: 'work-bob' },
      site: { id: 'site-bob', name: 'bobs-site', data: {} },
      config: {
        api: {
          knownBucketInfoMap: {
            staging: { uri: 'staging' },
            hashstore: { uri: 'hashstore' },
            tmp: { uri: 'tmp', cdn: 'https://tmp.cdn.test/' },
            cdn: { uri: 'cdn', cdn: 'https://cdn.cdn.test/' },
            prv: { uri: 'prv', cdn: PRV },
            pub: { uri: 'pub', cdn: 'https://pub.cdn.test/' },
          },
        },
      },
    }),
    trackEvent: async () => undefined,
  } as any;
}

type Completed = { path: string; md5?: string; content_type?: string; size?: number };

function completeForm(files: Completed[], slot = 'manuscript') {
  const form = new FormData();
  form.set('intent', 'complete');
  form.set('slot', slot);
  form.set(
    'completedFiles',
    JSON.stringify(
      files.map((f) => ({ content_type: 'application/pdf', size: 10, md5: MD5, ...f })),
    ),
  );
  return form;
}

/** The HTTP status a complete result carries: `data(..., { status })`, or 200 for a plain object. */
function statusOf(result: any): number {
  return result?.init?.status ?? 200;
}

/** A permissive upload config for the slot: the complete step re-checks its restrictions. */
const configFor = (slot: string, extra: Record<string, unknown> = {}) =>
  ({ slot, label: slot, ...extra }) as never;

const completeWork = (files: Completed[], slot = 'manuscript', config = configFor(slot)) =>
  workVersionUploadsComplete(makeCtx(), config, completeForm(files, slot), 'wv-bob', PRV);
const completeSite = (files: Completed[], slot = 'logo', config = configFor(slot)) =>
  siteUploadsComplete(makeCtx(), config, completeForm(files, slot));

// verifiedStagedCopy stages every copy through a `<key>.pending-<uuid>` intermediate: the
// assertions below name the real destination keys and deletes, not the intermediates
const destCopies = () =>
  calls.copies
    .filter((c) => !c.split(' -> ')[1].includes('.pending-'))
    .map((c) => c.split(' -> ')[1]);
const explicitDeletes = () => calls.deleted.filter((k) => !k.includes('.pending-'));

beforeEach(() => {
  calls.copies.length = 0;
  calls.exists.length = 0;
  calls.signed.length = 0;
  calls.meta.length = 0;
  calls.deleted.length = 0;
  calls.stored.clear();
  calls.metaErrors.clear();
  calls.versions.clear();
  // Bob's own version; another work's version holds the victim key
  calls.versions.set('wv-bob', { id: 'wv-bob', work_id: 'work-bob', cdn_key: MINE });
  calls.versions.set('wv-victim', { id: 'wv-victim', work_id: 'work-victim', cdn_key: VICTIM });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('a work version upload completes only into its own cdn_key', () => {
  const refused = [
    `${VICTIM}/index.html`,
    `${VICTIM}/config.json`,
    'sub/some-submission/x.png',
    '../hashstore/x',
    'x.pdf',
    `${MINE}`,
    `${MINE}/`,
    `${MINE}/../${VICTIM}/index.html`,
    `${MINE}/%2e%2e/${VICTIM}/index.html`,
    `${MINE}/a//b.pdf`,
    `${MINE}/a\\..\\b.pdf`,
    `/${MINE}/manuscript/a.pdf`,
    `${MINE}x/manuscript/a.pdf`,
    `static/site/bobs-site/${MD5}/logo.png`,
  ];
  for (const path of refused) {
    test(`path ${JSON.stringify(path)} is refused (400), nothing copied or recorded`, async () => {
      const result = await completeWork([{ path }]);
      expect(statusOf(result)).toBe(400);
      expect(destCopies()).toEqual([]);
      expect(calls.meta).toEqual([]);
    });
  }

  test('one bad path in a batch refuses the whole batch before any copy', async () => {
    const result = await completeWork([
      { path: `${MINE}/manuscript/a.pdf` },
      { path: `${VICTIM}/index.html` },
    ]);
    expect(statusOf(result)).toBe(400);
    expect(destCopies()).toEqual([]);
    expect(calls.meta).toEqual([]);
  });

  const badMd5 = [
    `../alice/${MD5}`,
    `alice/${MD5}`,
    `${MD5}/../x`,
    MD5.slice(0, 31),
    `${MD5}0`,
    'not-a-digest-not-a-digest-012345',
    '',
  ];
  for (const md5 of badMd5) {
    test(`md5 ${JSON.stringify(md5)} is refused (400): it names the staged object`, async () => {
      const result = await completeWork([{ path: `${MINE}/manuscript/a.pdf`, md5 }]);
      expect(statusOf(result)).toBe(400);
      expect(destCopies()).toEqual([]);
      expect(calls.meta).toEqual([]);
    });
  }

  test('a version that is not of the work in the context is refused, nothing copied', async () => {
    const result = await workVersionUploadsComplete(
      makeCtx(),
      configFor('manuscript'),
      completeForm([{ path: `${VICTIM}/manuscript/a.pdf` }]),
      'wv-victim',
      PRV,
    );
    expect(statusOf(result)).toBe(404);
    expect(destCopies()).toEqual([]);
  });

  test('a version that does not exist is refused, nothing copied', async () => {
    const result = await workVersionUploadsComplete(
      makeCtx(),
      configFor('manuscript'),
      completeForm([{ path: `${MINE}/manuscript/a.pdf` }]),
      'wv-gone',
      PRV,
    );
    expect(statusOf(result)).toBe(404);
    expect(destCopies()).toEqual([]);
  });
});

describe('legitimate uploads still complete, with the shapes each caller sends', () => {
  const cases: [string, string, string][] = [
    ['core upload route (manuscript)', 'manuscript', `${MINE}/manuscript/Paper draft (v2).pdf`],
    ['core route via the submission page (other files)', 'other', `${MINE}/other/data.csv`],
    ['core route via the Proofig integrity dialog', 'manuscript', `${MINE}/manuscript/ms.docx`],
    ['extension upload wizard', 'files', `${MINE}/files/main.tex`],
    ['PMC (slug "pmc", slot pmc/figures)', 'pmc/figures', `${MINE}/pmc/Figure 1 – résumé.png`],
    ['a file name with a bare %', 'manuscript', `${MINE}/manuscript/50% growth.pdf`],
  ];
  for (const [caller, slot, path] of cases) {
    test(`${caller}: ${JSON.stringify(path)} is copied into the version's bucket and recorded`, async () => {
      const result: any = await completeWork([{ path }], slot);
      expect(statusOf(result)).toBe(200);
      expect(result.success).toBe(true);
      expect(destCopies()).toEqual([`prv:${path}`]);
      expect(calls.meta).toHaveLength(1);
      expect(Object.keys((calls.meta[0] as any).files)).toEqual([path]);
    });
  }

  test('a staged object whose bytes do not match the declared md5 is dropped and reported, not copied', async () => {
    calls.stored.set(`hashstore:bob/${MD5}`, {
      name: `bob/${MD5}`,
      size: 10,
      etag: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      md5Hash: '',
      contentType: '',
      bucket: 'hashstore',
      metadata: {},
    });
    const result: any = await completeWork([{ path: `${MINE}/manuscript/a.pdf` }]);
    expect(result.success).toBe(false);
    expect(destCopies()).toEqual([]);
    expect(explicitDeletes()).toEqual([`hashstore:bob/${MD5}`]);
    expect(calls.meta).toHaveLength(1);
  });

  test('a transient error reading the staged object is retried per file, like a copy error', async () => {
    // One ECONNRESET on the staged HEAD must not reject the whole request: the check sits
    // inside the same retry the copy gets
    calls.metaErrors.set(`hashstore:bob/${MD5}`, 1);
    const result: any = await completeWork([{ path: `${MINE}/manuscript/a.pdf` }]);
    expect(result.success).toBe(true);
    expect(destCopies()).toEqual([`prv:${MINE}/manuscript/a.pdf`]);
  });

  test('a persistent read failure fails only that file: the rest are copied and recorded', async () => {
    const okMd5 = 'fedcba9876543210fedcba9876543210';
    calls.stored.set(`hashstore:bob/${okMd5}`, {
      name: `bob/${okMd5}`,
      size: 10,
      etag: okMd5,
      md5Hash: '',
      contentType: '',
      bucket: 'hashstore',
      metadata: {},
    });
    calls.metaErrors.set(`hashstore:bob/${MD5}`, 10);
    const bad = `${MINE}/manuscript/a.pdf`;
    const ok = `${MINE}/manuscript/b.pdf`;
    const result: any = await completeWork([
      { path: ok, md5: okMd5 },
      { path: bad, md5: MD5 },
    ]);
    expect(result.success).toBe(false);
    expect(result.error_items).toEqual([{ path: bad, error: 'ECONNRESET', details: {} }]);
    expect(destCopies()).toEqual([`prv:${ok}`]);
    expect(calls.meta).toHaveLength(1);
  });

  test('an upper-case hex md5 (as the commit route accepts) still completes', async () => {
    const md5 = MD5.toUpperCase();
    const result: any = await completeWork([{ path: `${MINE}/manuscript/a.pdf`, md5 }]);
    expect(result.success).toBe(true);
    expect(destCopies()).toEqual([`prv:${MINE}/manuscript/a.pdf`]);
  });
});

describe('The complete step enforces the slot’s upload config', () => {
  test('a slot that is not the configured one is refused (400) before any copy', async () => {
    const result = await completeWork(
      [{ path: `${MINE}/manuscript/a.pdf` }],
      'other',
      configFor('manuscript'),
    );
    expect(statusOf(result)).toBe(400);
    expect(destCopies()).toEqual([]);
    expect(calls.meta).toEqual([]);
  });

  test('a declared content type outside the slot’s mimeTypes is not served: the file fails, nothing is copied', async () => {
    // Stage an image/png in an image-only slot, then declare text/html at complete: the copy
    // would be served as HTML — the slot restriction stage enforced still applies
    const result: any = await completeWork(
      [{ path: `${MINE}/manuscript/a.html`, content_type: 'text/html' }],
      'manuscript',
      configFor('manuscript', { mimeTypes: ['application/pdf'] }),
    );
    expect(result.success).toBe(false);
    expect(result.error_items).toEqual([
      { path: `${MINE}/manuscript/a.html`, error: 'Invalid file type', details: {} },
    ]);
    expect(destCopies()).toEqual([]);
  });

  test('a declared size over the slot’s maxSize fails the file, nothing is copied', async () => {
    const result: any = await completeWork(
      [{ path: `${MINE}/manuscript/a.pdf`, size: 10 }],
      'manuscript',
      configFor('manuscript', { maxSize: 5 }),
    );
    expect(result.success).toBe(false);
    expect(destCopies()).toEqual([]);
  });

  test('a file inside the slot’s restrictions still completes alongside a refused one', async () => {
    const ok = `${MINE}/manuscript/a.pdf`;
    const result: any = await completeWork(
      [{ path: ok }, { path: `${MINE}/manuscript/b.html`, content_type: 'text/html' }],
      'manuscript',
      configFor('manuscript', { mimeTypes: ['application/pdf'] }),
    );
    expect(result.success).toBe(false);
    expect(destCopies()).toEqual([`prv:${ok}`]);
  });
});

describe('a site website upload completes only under the site’s own folder', () => {
  const refused = [
    'other-site/logo.png',
    'static/site/other-site/logo.png',
    `static/site/bobs-site-evil/${MD5}/logo.png`,
    `static/site/bobs-site/../other-site/logo.png`,
    `static/site/bobs-site/%2e%2e/other-site/logo.png`,
    'static/site/bobs-site',
    'static/site/bobs-site/',
    `${VICTIM}/index.html`,
    'static/site/curvenote/favicon.ico',
    `/static/site/bobs-site/${MD5}/logo.png`,
  ];
  for (const path of refused) {
    test(`site admin path ${JSON.stringify(path)} in the public bucket is refused (400)`, async () => {
      const result = await completeSite([{ path }]);
      expect(statusOf(result)).toBe(400);
      expect(destCopies()).toEqual([]);
      expect(calls.meta).toEqual([]);
    });
  }

  test('a site upload with a ../ md5 is refused (400)', async () => {
    const result = await completeSite([
      { path: `static/site/bobs-site/${MD5}/logo.png`, md5: `../alice/${MD5}` },
    ]);
    expect(statusOf(result)).toBe(400);
    expect(destCopies()).toEqual([]);
  });

  test('site website upload still works: static/site/<site>/<md5>/<name> into the public bucket', async () => {
    for (const [slot, name] of [
      ['logo', 'logo.svg'],
      ['favicon', 'favicon.ico'],
      ['font', 'Inter Variable.woff2'],
    ]) {
      calls.copies.length = 0;
      calls.meta.length = 0;
      const path = `static/site/bobs-site/${MD5}/${name}`;
      const result: any = await completeSite([{ path, content_type: 'image/png' }], slot);
      expect(result.success, slot).toBe(true);
      expect(destCopies()).toEqual([`pub:${path}`]);
      expect(calls.meta).toHaveLength(1);
    }
  });
});

describe('A caller on the pre-config signature still completes and is still verified', () => {
  test('workVersionUploadsComplete(ctx, formData, workVersionId, cdn): honest upload completes', async () => {
    const path = `${MINE}/pmc/Figure 1.png`;
    const result: any = await workVersionUploadsComplete(
      makeCtx(),
      completeForm([{ path }], 'pmc/figures'),
      'wv-bob',
      PRV,
    );
    expect(result.success).toBe(true);
    expect(destCopies()).toEqual([`prv:${path}`]);
    expect(calls.meta).toHaveLength(1);
  });

  test('the legacy signature still verifies the staged object: a false digest is dropped, not copied', async () => {
    calls.stored.set(`hashstore:bob/${MD5}`, {
      name: `bob/${MD5}`,
      size: 10,
      etag: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      md5Hash: '',
      contentType: '',
      bucket: 'hashstore',
      metadata: {},
    });
    const result: any = await workVersionUploadsComplete(
      makeCtx(),
      completeForm([{ path: `${MINE}/pmc/a.pdf` }], 'pmc'),
      'wv-bob',
      PRV,
    );
    expect(result.success).toBe(false);
    expect(destCopies()).toEqual([]);
    expect(explicitDeletes()).toEqual([`hashstore:bob/${MD5}`]);
  });

  test('siteUploadsComplete(ctx, formData): honest upload completes', async () => {
    const path = `static/site/bobs-site/${MD5}/logo.png`;
    const result: any = await siteUploadsComplete(makeCtx(), completeForm([{ path }], 'logo'));
    expect(result.success).toBe(true);
    expect(destCopies()).toEqual([`pub:${path}`]);
    expect(calls.meta).toHaveLength(1);
  });
});

describe('the browser stage step takes only a hex md5', () => {
  function stageForm(files: { path: string; md5: string }[]) {
    const form = new FormData();
    form.set('slot', 'manuscript');
    for (const f of files) {
      form.append('files', JSON.stringify({ content_type: 'application/pdf', size: 10, ...f }));
    }
    return form;
  }
  const config = {
    slot: 'manuscript',
    label: 'Manuscript',
    multiple: true,
    ignoreDuplicates: true,
  };

  test('a ../ md5 is refused (400) before anything is looked up or signed', async () => {
    const result = await uploadsStage(
      makeCtx(),
      config as any,
      stageForm([{ path: `${MINE}/manuscript/a.pdf`, md5: `../alice/${MD5}` }]),
      null,
    );
    expect(statusOf(result)).toBe(400);
    expect(calls.exists).toEqual([]);
    expect(calls.signed).toEqual([]);
  });

  test('a hex md5 is still staged under the caller’s own prefix', async () => {
    const result: any = await uploadsStage(
      makeCtx(),
      config as any,
      stageForm([{ path: `${MINE}/manuscript/a.pdf`, md5: MD5 }]),
      null,
    );
    expect(statusOf(result)).toBe(200);
    expect(calls.exists).toEqual([`hashstore:bob/${MD5}`]);
    expect(result.cached_items).toHaveLength(1);
  });
});
