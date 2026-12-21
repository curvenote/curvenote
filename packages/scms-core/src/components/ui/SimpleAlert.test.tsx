// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SimpleAlert } from './SimpleAlert.js';

describe('SimpleAlert', () => {
  it('puts the action after the message', () => {
    const html = renderToStaticMarkup(
      <SimpleAlert
        type="info"
        message="Your prefix is saved."
        action={<a href="/back">Back to your article</a>}
      />,
    );
    expect(html).toMatch(
      /Your prefix is saved\.<\/div><div><a href="\/back">Back to your article<\/a><\/div>/,
    );
  });

  it('renders only the message without an action', () => {
    const html = renderToStaticMarkup(<SimpleAlert type="info" message="Your prefix is saved." />);
    expect(html).toContain('Your prefix is saved.');
    expect(html).not.toContain('href');
  });

  it('is announced politely unless it is an error', () => {
    expect(renderToStaticMarkup(<SimpleAlert type="warning" message="Check" />)).toContain(
      'role="status"',
    );
    expect(renderToStaticMarkup(<SimpleAlert type="error" message="Failed" />)).toContain(
      'role="alert"',
    );
  });
});
