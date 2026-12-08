import { expect, test } from 'bun:test';
import { parseWorkFields } from '../src/work.js';

test('reads the work fields and defaults the optional ones', () => {
  const r = parseWorkFields({ work: { title: 'FGFR2/3 signaling', authors: ['María Ortega'] } });
  expect(r).toEqual({
    ok: true,
    value: {
      title: 'FGFR2/3 signaling',
      description: null,
      authors: ['María Ortega'],
      author_details: [],
      date: null,
    },
  });
});

test('a work without a title is refused', () => {
  expect(parseWorkFields({})).toEqual({ ok: false, issues: ['work.title is required'] });
});

test('a work that is not an object is refused', () => {
  expect(parseWorkFields({ work: 'A paper' })).toEqual({
    ok: false,
    issues: ['work must be an object'],
  });
});

test('authors that are not a list are refused', () => {
  const r = parseWorkFields({ work: { title: 'A paper', authors: 'María Ortega' } });
  expect(r).toEqual({ ok: false, issues: ['work.authors must be a list of names'] });
});
