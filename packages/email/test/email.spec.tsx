import { describe, expect, test } from 'bun:test';
import type { Root } from 'mdast';
import { render } from '@react-email/render';
import { Email, EmailContent, toEmailTree } from '../src/index.js';

const text = (value: string) => ({ type: 'text', value });
const p = (...children: unknown[]) => ({ type: 'paragraph', children });
const tree = (...children: unknown[]) => ({ type: 'root', children }) as Root;

const html = (t: Root, props: Partial<Parameters<typeof EmailContent>[0]> = {}) =>
  render(
    <Email preview="Preview">
      <EmailContent tree={t} {...props} />
    </Email>,
  );
const plain = (t: Root, props: Partial<Parameters<typeof EmailContent>[0]> = {}) =>
  render(
    <Email>
      <EmailContent tree={t} {...props} />
    </Email>,
    { plainText: true },
  );

describe('EmailContent', () => {
  test('paragraphs, marks and links', async () => {
    const out = await html(
      tree(
        p(text('Hello '), { type: 'strong', children: [text('bold')] }, text(' and '), {
          type: 'link',
          url: 'https://example.org',
          children: [text('a link')],
        }),
      ),
    );
    expect(out).toContain('<strong>bold</strong>');
    expect(out).toContain('href="https://example.org"');
    expect(out).toContain('Preview');
  });

  test('a figure: its image, resolved, and its caption beneath', async () => {
    const figure = {
      type: 'container',
      kind: 'figure',
      children: [
        { type: 'image', url: '/img/a.png', alt: 'Two versions' },
        { type: 'caption', children: [p(text('Side by side.'))] },
      ],
    };
    const out = await html(tree(figure), { resolveSrc: (s) => `https://labs.test${s}` });
    expect(out).toContain('src="https://labs.test/img/a.png"');
    expect(out).toContain('alt="Two versions"');
    expect(out).toContain('Side by side.');
  });

  test('placeholders are filled in every run of text', async () => {
    const out = await plain(tree(p(text('Added to {org}’s Labs.'))), {
      fill: (t) => t.replaceAll('{org}', 'Example'),
    });
    expect(out).toContain('Added to Example’s Labs.');
  });

  test("a quote ends with its own margin, not its last paragraph's too", async () => {
    const out = await html(
      tree({ type: 'blockquote', children: [p(text('quoteA')), p(text('quoteB'))] }),
    );
    const one = out.slice(0, out.indexOf('quoteA'));
    const two = out.slice(out.indexOf('quoteA'), out.indexOf('quoteB'));
    expect(one.slice(one.lastIndexOf('<p')).replace(/\s/g, '')).toContain('margin:0016px');
    expect(two.slice(two.lastIndexOf('<p')).replace(/\s/g, '')).toContain('margin:0');
    expect(two.slice(two.lastIndexOf('<p')).replace(/\s/g, '')).not.toContain('16px');
  });

  test('lists, headings, quotes and rules', async () => {
    const out = await html(
      tree(
        { type: 'heading', depth: 2, children: [text('New')] },
        {
          type: 'list',
          ordered: true,
          children: [{ type: 'listItem', children: [p(text('one'))] }],
        },
        { type: 'blockquote', children: [p(text('quoted'))] },
        { type: 'thematicBreak' },
      ),
    );
    expect(out).toMatch(/<h2[^>]*>New<\/h2>/);
    expect(out).toMatch(/<ol[^>]*><li[^>]*><span>one<\/span><\/li><\/ol>/);
    expect(out).toContain('quoted');
    expect(out).toContain('<hr');
  });
});

describe('toEmailTree', () => {
  test('a table, code and math become paragraphs of their text', () => {
    const simple = toEmailTree(
      tree(
        { type: 'code', value: 'let x = 1' },
        { type: 'math', value: 'e = mc^2' },
        {
          type: 'table',
          children: [
            {
              type: 'tableRow',
              children: [{ type: 'tableCell', children: [text('cell')] }],
            },
          ],
        },
      ),
    );
    expect(simple.children).toEqual([p(text('let x = 1')), p(text('e = mc^2')), p(text('cell'))]);
  });

  test('a callout keeps its paragraphs; inline math reads as its source', () => {
    const simple = toEmailTree(
      tree({
        type: 'admonition',
        kind: 'note',
        children: [p(text('Inside '), { type: 'inlineMath', value: 'x^2' })],
      }),
    );
    expect(simple.children).toEqual([p(text('Inside '), text('x^2'))]);
  });

  test('a table container is flattened; a figure is kept', () => {
    const figure = {
      type: 'container',
      kind: 'figure',
      children: [{ type: 'image', url: 'a.png' }],
    };
    const table = { type: 'container', kind: 'table', children: [p(text('t'))] };
    expect(toEmailTree(tree(figure, table)).children).toEqual([figure, p(text('t'))] as never);
  });
});

describe('placeholders', () => {
  test('filled from values, else their fallback, else nothing', async () => {
    const out = await plain(
      tree(
        p(text('Hi {{ first_name | default("there") }} at {{org}}{{ missing }}.')),
        p(text('Hi {{ first_name | default("there") }}.')),
      ),
      { values: { org: 'Example', first_name: '' } },
    );
    expect(out).toContain('Hi there at Example.');
  });

  test('or written for a mail service that fills them itself', async () => {
    const out = await plain(tree(p(text('Hi {{ first_name | default("there") }}, {{ org }}'))), {
      values: { org: 'Example' },
      placeholder: (name, fallback) =>
        name === 'first_name' ? `{{{FIRST_NAME|${fallback ?? ''}}}}` : undefined,
    });
    expect(out).toContain('Hi {{{FIRST_NAME|there}}}, Example');
  });
});

test('a smart-quoted fallback (as a Markdown parser leaves it) still counts', async () => {
  const out = await plain(tree(p(text('Hi {{ first_name | default(“there”) }}.'))));
  expect(out).toContain('Hi there.');
});

test('remyst’s placeholder node, filled like the text form', async () => {
  const out = await plain(
    tree(
      p(text('Hi '), { type: 'placeholder', name: 'first_name', fallback: 'there' }, text(' at '), {
        type: 'placeholder',
        name: 'org',
        fallback: null,
      }),
    ),
    { values: { org: 'Example' } },
  );
  expect(out).toContain('Hi there at Example');
});
