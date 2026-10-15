import { describe, expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeFileInfo } from './utils.js';

function tempFile(name: string, content: string | Buffer) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cn-upload-'));
  const file = path.join(dir, name);
  fs.writeFileSync(file, content);
  return file;
}

describe('makeFileInfo', () => {
  test('uses the mime type of the extension', () => {
    expect(makeFileInfo(tempFile('app.js', 'x'), 'app.js').contentType).toBe(
      'application/javascript',
    );
  });

  test('hashes the bytes of binary files, not a text decoding of them', () => {
    // 0xff and 0xfe are both invalid UTF-8, so decoding them as text makes the files look the same
    const a = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff]);
    const b = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xfe]);
    const infoA = makeFileInfo(tempFile('a.png', a), 'a.png');
    const infoB = makeFileInfo(tempFile('b.png', b), 'b.png');
    expect(infoA.md5).toBe(createHash('md5').update(a).digest('hex'));
    expect(infoA.md5).not.toBe(infoB.md5);
  });

  test('falls back to application/octet-stream for files without a known type', () => {
    // An empty content type makes the signed GCS upload URL return 403
    expect(makeFileInfo(tempFile('.nojekyll', ''), '.nojekyll').contentType).toBe(
      'application/octet-stream',
    );
  });
});
