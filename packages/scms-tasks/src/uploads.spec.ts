/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, test, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MAX_UPLOAD_COMMIT_FILES, MAX_UPLOAD_STAGE_FILES } from '@curvenote/common';
import { commitUploads, uploadFolderToCdn } from './uploads.js';

const getAuthHeaders = vi.fn(async () => ({ Authorization: 'Bearer token' }));

const file = (i: number) => ({
  path: `f${i}`,
  content_type: 'text/html',
  md5: 'a'.repeat(32),
  size: 1,
});

describe('commitUploads', () => {
  test('one request at or under the cap', async () => {
    const fetchFn = vi.fn(async () => new Response('{}', { status: 200 }));
    await commitUploads(
      'https://api.example.com/v1/',
      getAuthHeaders,
      { cdn: 'https://cdn.example.com', cdnKey: 'key', files: [file(0)] },
      fetchFn,
    );
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0][0]).toBe('https://api.example.com/v1/uploads/commit');
  });

  test('commits a files array over the server cap in chunks', async () => {
    const fetchFn = vi.fn(async () => new Response('{}', { status: 200 }));
    const files = Array.from({ length: MAX_UPLOAD_COMMIT_FILES + 1 }, (_, i) => file(i));
    await commitUploads(
      'https://api.example.com/v1',
      getAuthHeaders,
      { cdn: 'https://cdn.example.com', cdnKey: 'key', files },
      fetchFn,
    );
    expect(fetchFn).toHaveBeenCalledTimes(2);
    const bodies = fetchFn.mock.calls.map((c) => JSON.parse((c[1]?.body as string) ?? '{}'));
    expect(bodies[0].files).toHaveLength(MAX_UPLOAD_COMMIT_FILES);
    expect(bodies[1].files).toHaveLength(1);
  });

  test('stops at the first failed chunk', async () => {
    const fetchFn = vi.fn(
      async () => new Response('nope', { status: 422, statusText: 'Unprocessable' }),
    );
    const files = Array.from({ length: MAX_UPLOAD_COMMIT_FILES + 1 }, (_, i) => file(i));
    await expect(
      commitUploads(
        'https://api.example.com/v1',
        getAuthHeaders,
        { cdn: 'https://cdn.example.com', cdnKey: 'key', files },
        fetchFn,
      ),
    ).rejects.toThrow(/422/);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});

describe('uploadFolderToCdn stage chunking', () => {
  test('stages a folder over the server cap in chunks under one cdnKey', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scms-tasks-upload-'));
    try {
      for (let i = 0; i < MAX_UPLOAD_STAGE_FILES + 1; i++) {
        fs.writeFileSync(path.join(dir, `f${i}.html`), `<p>${i}</p>`);
      }
      const KEY = '0190c3a4-0000-7000-8000-000000000001';
      const stageBodies: { files: unknown[]; cdnKey?: string }[] = [];
      const fetchFn = vi.fn(async (url: string | URL, init?: RequestInit) => {
        if (String(url).endsWith('/uploads/stage')) {
          stageBodies.push(JSON.parse(init?.body as string));
          return new Response(JSON.stringify({ cdnKey: KEY, cached_items: [], upload_items: [] }), {
            status: 200,
          });
        }
        return new Response('{}', { status: 200 });
      });
      await uploadFolderToCdn(
        'https://api.example.com/v1',
        getAuthHeaders,
        { cdn: 'https://cdn.example.com', cdnKey: KEY, localFolder: dir },
        fetchFn,
      );
      expect(stageBodies).toHaveLength(2);
      expect(stageBodies[0].files).toHaveLength(MAX_UPLOAD_STAGE_FILES);
      expect(stageBodies[0].cdnKey).toBeUndefined();
      expect(stageBodies[1].files).toHaveLength(1);
      expect(stageBodies[1].cdnKey).toBe(KEY);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
