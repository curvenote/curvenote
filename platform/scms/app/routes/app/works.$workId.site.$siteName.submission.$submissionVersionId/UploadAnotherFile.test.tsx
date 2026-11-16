/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type * as ScmsCore from '@curvenote/scms-core';
import type { WorkUploadDetails } from '../works.$workId.upload.$workVersionId/loadWorkUploadDetails.server';
import { UploadAnotherFile } from './UploadAnotherFile';

vi.mock('@curvenote/scms-core', async (importOriginal) => ({
  ...(await importOriginal<typeof ScmsCore>()),
  WorkFileUpload: ({ config, variant }: { config: { slot: string }; variant: string }) => (
    <p>
      Upload {variant} for {config.slot}
    </p>
  ),
}));

const details = { cdnKey: 'cdn_w_4f2a', metadata: { files: {} } } as unknown as WorkUploadDetails;

describe('UploadAnotherFile', () => {
  it('takes a file as a button, into other files, without asking for a slot first', () => {
    const html = renderToStaticMarkup(<UploadAnotherFile details={details} />);
    expect(html).toContain('Upload button for other');
    expect(html).not.toContain('Choose a slot');
  });
});
