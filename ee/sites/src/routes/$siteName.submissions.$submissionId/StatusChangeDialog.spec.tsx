// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TakeOfflineNotice } from './StatusChangeDialog.js';

describe('TakeOfflineNotice', () => {
  it('names the DOI that stops resolving', () => {
    const html = renderToStaticMarkup(<TakeOfflineNotice doi="10.62329/abc12" />);

    expect(html).toContain('10.62329/abc12');
  });
});
