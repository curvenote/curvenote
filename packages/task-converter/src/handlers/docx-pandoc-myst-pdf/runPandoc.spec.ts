// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { runWithLogging } = vi.hoisted(() => ({
  runWithLogging: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../utils.js', () => ({ runWithLogging }));

import { runPandoc } from './runPandoc.js';

describe('runPandoc', () => {
  beforeEach(() => {
    runWithLogging.mockClear();
  });

  it('sandboxes conversion of user-controlled DOCX files', async () => {
    await runPandoc('/tmp/work', 'manuscript.docx');

    expect(runWithLogging).toHaveBeenCalledWith(
      'pandoc',
      expect.arrayContaining(['--sandbox', '/tmp/work/manuscript.docx']),
      { cwd: '/tmp/work' },
      'pandoc',
    );
  });
});
