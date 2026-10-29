// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AttributeChangeOptions } from './AttributeChangeOptions.js';

const options = [
  { id: 'post', label: 'Post' },
  {
    id: 'ra',
    label: 'Research Article',
    badge: 'Not in Articles',
    notice: 'Research Article will be allowed in Articles from now on.',
    confirmLabel: 'Allow and change kind',
  },
];

function render(selectedId: string, currentId = 'post', items = options) {
  return renderToStaticMarkup(
    <AttributeChangeOptions
      options={items}
      currentId={currentId}
      selectedId={selectedId}
      onSelect={() => {}}
      disabled={false}
    />,
  );
}

describe('AttributeChangeOptions', () => {
  it('marks the current option and shows badges', () => {
    const html = render('post');

    expect(html).toContain('Current');
    expect(html).toContain('Not in Articles');
  });

  it('moves the Current badge with the current option', () => {
    const onPost = render('post');
    const onRa = render('post', 'ra');
    expect(onPost.match(/Current/g)).toHaveLength(1);
    expect(onPost.indexOf('Current')).toBeLessThan(onPost.indexOf('Research Article'));
    expect(onRa.match(/Current/g)).toHaveLength(1);
    expect(onRa.indexOf('Current')).toBeGreaterThan(onRa.indexOf('Research Article'));
  });

  it('shows no notice when the selected option is the current one', () => {
    expect(render('ra', 'ra')).not.toContain('will be allowed');
  });

  it('shows the notice of the selected option only', () => {
    expect(render('ra')).toContain('Research Article will be allowed in Articles from now on.');
    expect(render('post')).not.toContain('will be allowed');
  });
});
