// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CategorizeStep } from './CategorizeStep.js';

const kinds = [
  { id: 'k_article', name: 'article', title: 'Original Article' },
  { id: 'k_review', name: 'review', title: 'Review' },
];
const collections = [{ id: 'c_articles', name: 'articles', title: 'Articles', open: true, kinds }];

describe('CategorizeStep', () => {
  it('shows the chosen collection, then the chosen kind, without inputs, when read-only', () => {
    const html = renderToStaticMarkup(
      <CategorizeStep
        collections={collections}
        siteKinds={kinds}
        choice={{ collectionId: 'c_articles', kindId: 'k_article' }}
        readOnly
      />,
    );
    expect(html.indexOf('Articles')).toBeGreaterThan(-1);
    expect(html.indexOf('Original Article')).toBeGreaterThan(html.indexOf('Articles'));
    expect(html).not.toContain('Review');
    expect(html).not.toContain('<input');
  });
});
