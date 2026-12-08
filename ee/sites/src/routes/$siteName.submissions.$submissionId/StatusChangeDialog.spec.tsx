// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { AskedField } from '@curvenote/scms-core';
import { StatusChangeButtons, StatusTextFields, TakeOfflineNotice } from './StatusChangeDialog.js';

describe('TakeOfflineNotice', () => {
  it('names the DOI that stops resolving', () => {
    const html = renderToStaticMarkup(<TakeOfflineNotice doi="10.62329/abc12" />);

    expect(html).toContain('10.62329/abc12');
  });
});

const notes: AskedField = { name: 'notes', label: 'Notes for the author', multiline: true };
const doi: AskedField = { name: 'doi', label: 'DOI', multiline: false };
const url: AskedField = { name: 'url', label: 'Link', multiline: false };

const change = {
  action: 'Request changes',
  title: 'Request changes this version?',
  confirmation: 'Sure?',
  breaksDoi: null,
};

function renderButtons(asks: AskedField[], values: Record<string, string>) {
  return renderToStaticMarkup(
    <StatusChangeButtons
      change={{ ...change, asks }}
      values={values}
      onCancel={() => undefined}
      onConfirm={() => undefined}
    />,
  );
}

function renderFields(asks: AskedField[]) {
  return renderToStaticMarkup(
    <StatusTextFields asks={asks} values={{}} onValuesChange={() => undefined} />,
  );
}

function confirmIsDisabled(html: string): boolean {
  const button = html.slice(html.lastIndexOf('<button'));
  return / disabled=""/.test(button.slice(0, button.indexOf('>')));
}

describe('StatusTextFields', () => {
  it('asks for notes for the author in a required textarea', () => {
    const html = renderFields([notes]);

    expect(html).toContain('Notes for the author');
    expect(html).toMatch(/<textarea[^>]*name="notes"[^>]*required=""/);
  });

  it('asks for a DOI and a link in inputs', () => {
    const html = renderFields([doi, url]);

    expect(html).toMatch(/<input[^>]*name="doi"/);
    expect(html).toMatch(/<input[^>]*name="url"/);
  });

  it('adds nothing to a status change that asks for nothing', () => {
    expect(renderFields([])).toBe('');
  });
});

describe('StatusChangeButtons', () => {
  it('keeps the confirm button disabled until the notes have text', () => {
    expect(confirmIsDisabled(renderButtons([notes], {}))).toBe(true);
    expect(confirmIsDisabled(renderButtons([notes], { notes: '   ' }))).toBe(true);
    expect(confirmIsDisabled(renderButtons([notes], { notes: 'Add the ethics statement' }))).toBe(
      false,
    );
  });

  it('keeps a posting disabled until both the DOI and the link have text', () => {
    expect(confirmIsDisabled(renderButtons([doi, url], { doi: '10.1101/2026.11.24' }))).toBe(true);
  });

  it('confirms at once a status change that asks for nothing', () => {
    expect(confirmIsDisabled(renderButtons([], {}))).toBe(false);
  });
});
