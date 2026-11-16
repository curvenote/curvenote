// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WorkFileUploadButton } from './WorkFileUploadButton.js';

const config = {
  label: 'Upload another file',
  description: 'Uploads are added to your work too.',
  multiple: true,
};

function render(children?: ReactNode, error?: string) {
  return renderToStaticMarkup(
    <WorkFileUploadButton config={config} error={error} onChange={() => {}}>
      {children}
    </WorkFileUploadButton>,
  );
}

describe('WorkFileUploadButton', () => {
  it('opens a file picker that takes several files', () => {
    const html = render();
    expect(html).toMatch(/<label[^>]*>(?:(?!<\/label>).)*Upload another file/);
    expect(html).toMatch(/<input[^>]*type="file"[^>]*multiple=""/);
    expect(html).toContain('Uploads are added to your work too.');
  });

  it('shows the uploads in progress under the button', () => {
    const html = render(<p>fig2.png 40%</p>);
    expect(html.indexOf('fig2.png 40%')).toBeGreaterThan(html.indexOf('Upload another file'));
  });

  it("shows the upload's error", () => {
    expect(render(undefined, 'Upload failed, try again')).toContain('Upload failed, try again');
  });
});
