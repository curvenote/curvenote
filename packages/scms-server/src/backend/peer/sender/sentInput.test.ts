// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { submitBody } from '@curvenote/submission-sender';
import { sentInput } from './sentInput.js';

describe('sentInput', () => {
  test('the input read back from a saved body sends that body unchanged', () => {
    const body = submitBody({
      aRef: 'a-1',
      version: 2,
      versionId: 'sv-2',
      metadata: {
        zeta: 'última versión — “quoted”   line',
        a: { y: 1.5, b: [true, null, 0] },
        form: { slash: 'a\\b/c', empty: {} },
      },
      files: [
        {
          name: 'paper.docx',
          label: 'Main text',
          slot: 'manuscript',
          url: 'https://signed.example/prv/key/paper.docx?X-Amz-Signature=abc%2F',
        },
      ],
    });
    const input = sentInput({ body, submission_version_id: 'sv-2' });
    expect(input.versionId).toBe('sv-2');
    expect(submitBody(input)).toBe(body);
  });
});
