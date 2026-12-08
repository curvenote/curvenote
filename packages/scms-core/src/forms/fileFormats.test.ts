// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it } from 'vitest';
import { canBeManuscript, mediaTypeOf } from './fileFormats.js';

describe('canBeManuscript', () => {
  it('takes a .docx or .pdf, typed by the browser or by its extension', () => {
    expect(canBeManuscript({ name: 'body.docx' })).toBe(true);
    expect(canBeManuscript({ name: 'body.pdf', type: 'application/pdf' })).toBe(true);
  });

  it('refuses any other document', () => {
    expect(canBeManuscript({ name: 'body.doc' })).toBe(false);
    expect(canBeManuscript({ name: 'fig1.png', type: 'image/png' })).toBe(false);
  });
});

describe('mediaTypeOf', () => {
  it('keeps the media type the browser gives', () => {
    expect(mediaTypeOf({ name: 'figure.png', type: 'image/png' })).toBe('image/png');
  });

  it('reads it from the extension when the browser gives none', () => {
    expect(mediaTypeOf({ name: 'Table S1.xlsx' })).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(mediaTypeOf({ name: 'main.log' })).toBe('');
  });
});
