// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { extractionSourcePath } from './extractionSource.server';

const metadata = {
  files: {
    'draft/supplementary/methods.pdf': {
      path: 'draft/supplementary/methods.pdf',
      slot: 'supplementary',
    },
    'draft/other/body.docx': { path: 'draft/other/body.docx', slot: 'manuscript' },
  },
};

describe('extractionSourcePath', () => {
  it('reads the manuscript when no file is asked for', () => {
    expect(extractionSourcePath(metadata)).toBe('draft/other/body.docx');
  });

  it('reads the file asked for', () => {
    expect(extractionSourcePath(metadata, 'draft/supplementary/methods.pdf')).toBe(
      'draft/supplementary/methods.pdf',
    );
  });

  it('leaves the choice to extraction when there is no manuscript', () => {
    expect(extractionSourcePath({ files: {} })).toBeUndefined();
  });
});
