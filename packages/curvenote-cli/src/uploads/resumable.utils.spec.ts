import { describe, expect, test, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ISession } from '../session/types.js';
import { uploadFileWithOptionalResume } from './resumable.utils.js';

function uploadOf(content: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cn-resumable-'));
  const from = path.join(dir, 'a.js');
  fs.writeFileSync(from, content);
  return {
    from,
    to: 'a.js',
    md5: 'md5',
    size: content.length,
    contentType: 'application/javascript',
    signedUrl: 'https://storage.example.com/signed',
  };
}

/** A GCS resumable session whose status check answers `checkStatus` every time. */
function sessionWithCheckStatus(checkStatus: number) {
  const fetch = vi.fn(async (url: string, init: any) => {
    if (init.method === 'POST') {
      return { ok: true, status: 200, headers: { get: () => 'https://storage.example.com/s' } };
    }
    if (init.headers?.['Content-Range'] === 'bytes */*') {
      return { ok: checkStatus === 200, status: checkStatus, headers: { get: () => null } };
    }
    return { ok: false, status: 503, headers: { get: () => null } };
  });
  return {
    fetch,
    log: { debug: vi.fn(), info: vi.fn(), error: vi.fn() },
  } as unknown as ISession;
}

describe('uploadFileWithOptionalResume (GCS resumable)', () => {
  test('resolves once the upload is complete', async () => {
    await expect(
      uploadFileWithOptionalResume(sessionWithCheckStatus(200), uploadOf('x')),
    ).resolves.toBeUndefined();
  });

  test('throws when the upload is still incomplete after every retry', async () => {
    await expect(
      uploadFileWithOptionalResume(sessionWithCheckStatus(308), uploadOf('x')),
    ).rejects.toThrow(/a\.js/);
  });
});
