import { expect, test } from 'bun:test';
import { parseSubmitBody } from '../src/submit.js';

const WORK = { work: { title: 'A paper' } };
const DEPLOYED = 'https://scms.example.org';
const LOCAL = 'http://localhost:3031';

const FILE_URL_ISSUE =
  'file url must be an https link (http only on localhost) without credentials';
const FILE_HOST_ISSUE = 'file url must name a public host, not localhost or an IP address';

test('submit body needs at least one file', () => {
  const r = parseSubmitBody({ aRef: 'sub_123', version: 1, metadata: WORK, files: [] }, DEPLOYED);
  expect(r).toEqual({ ok: false, issues: ['files must have at least one file'] });
});

test('parses a submit body with a file', () => {
  const r = parseSubmitBody(
    {
      aRef: 'sub_123',
      version: 1,
      metadata: WORK,
      files: [
        {
          name: 'paper.pdf',
          label: 'Manuscript',
          slot: 'manuscript',
          url: 'https://a.example/f/1',
        },
      ],
    },
    DEPLOYED,
  );
  expect(r.ok).toBe(true);
});

test('a file without a slot is refused', () => {
  const r = parseSubmitBody(
    {
      aRef: 'sub_123',
      version: 1,
      metadata: WORK,
      files: [{ name: 'paper.pdf', label: 'Manuscript', url: 'https://a.example/f/1' }],
    },
    DEPLOYED,
  );
  expect(r).toEqual({ ok: false, issues: ['file slot is required'] });
});

test('a submit body without the work title is refused', () => {
  const r = parseSubmitBody(
    {
      aRef: 'sub_123',
      version: 1,
      metadata: { form: { category: 'Neuroscience' } },
      files: [
        {
          name: 'paper.pdf',
          label: 'Manuscript',
          slot: 'manuscript',
          url: 'https://a.example/f/1',
        },
      ],
    },
    DEPLOYED,
  );
  expect(r).toEqual({ ok: false, issues: ['work.title is required'] });
});

test('a submit body whose work is a string is refused with the issue', () => {
  const r = parseSubmitBody(
    {
      aRef: 'sub_123',
      version: 1,
      metadata: { work: 'A paper' },
      files: [
        {
          name: 'paper.pdf',
          label: 'Manuscript',
          slot: 'manuscript',
          url: 'https://a.example/f/1',
        },
      ],
    },
    DEPLOYED,
  );
  expect(r).toEqual({ ok: false, issues: ['work must be an object'] });
});

function submitWithUrl(url: string, self = DEPLOYED) {
  return parseSubmitBody(
    {
      aRef: 'sub_123',
      version: 1,
      metadata: WORK,
      files: [{ name: 'paper.pdf', label: 'Manuscript', slot: 'manuscript', url }],
    },
    self,
  );
}

test('a file url that is not a trusted web link is refused with one issue', () => {
  const refused = [
    'ftp://a.example/f/1',
    'https://user:pw@a.example/f/1',
    'http://storage.example.org/x',
    'not a url',
    '',
  ];
  for (const url of refused) {
    expect(submitWithUrl(url), url).toEqual({ ok: false, issues: [FILE_URL_ISSUE] });
  }
});

test('a file url over https on a public host is accepted', () => {
  expect(submitWithUrl('https://storage.example.org/x').ok).toBe(true);
});

test('a deployed receiver refuses file urls on localhost or an IP address', () => {
  const refused = [
    'http://localhost:3000/x',
    'http://127.0.0.1:5432/',
    'https://169.254.169.254/latest',
    'https://10.0.0.5/f',
    'https://[::1]/f',
    'https://files.localhost/f',
  ];
  for (const url of refused) {
    expect(submitWithUrl(url), url).toEqual({ ok: false, issues: [FILE_HOST_ISSUE] });
  }
});

test('a receiver on localhost takes file urls on localhost', () => {
  expect(submitWithUrl('http://localhost:39000/x', LOCAL).ok).toBe(true);
});
