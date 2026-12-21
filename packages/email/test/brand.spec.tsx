import { describe, expect, test } from 'bun:test';
import { render } from '@react-email/render';
import {
  BrandEmail,
  splitDetails,
  detailsFromList,
  LOOKS,
  PARTNER_LOOKS,
  lookById,
  type Partner,
} from '../src/index.js';

const email = (id: string, scheme: 'light' | 'dark' | 'auto') =>
  render(
    <BrandEmail
      look={lookById(id)}
      scheme={scheme}
      assets="https://example.org/email"
      preview="Your article has a DOI"
      eyebrow="DOI registered"
      heading="Your article has a DOI"
      details={[{ label: 'DOI', value: '10.1/x', mono: true, primary: true }]}
      cta={{ label: 'View your article', href: 'https://example.org/a' }}
    >
      <p>Hi</p>
    </BrandEmail>,
  );

describe('BrandEmail', () => {
  test('sixteen looks with unique ids, each rendering in every scheme', async () => {
    expect(LOOKS).toHaveLength(16);
    expect(new Set(LOOKS.map((l) => l.id)).size).toBe(16);
    for (const look of LOOKS) {
      for (const scheme of ['light', 'dark', 'auto'] as const) {
        const html = await email(look.id, scheme);
        expect(html).toContain('Your article has a DOI');
        expect(html).toContain('https://example.org/a');
      }
    }
  });

  test('a title, and the language and direction on the body as well as <html>', async () => {
    const html = await email('quiet', 'auto');
    expect(html).toContain('<title>Your article has a DOI</title>');
    expect(html).toMatch(/<body[^>]*lang="en"[^>]*dir="ltr"/);
    expect(html).toMatch(/<table[^>]*lang="en"[^>]*dir="ltr"[^>]*class="cn-card"/);
  });

  test('a fixed scheme draws its own images only', async () => {
    const light = await email('gradient-top', 'light');
    const dark = await email('gradient-top', 'dark');
    expect(light).toContain('brand/wordmark-ink.png');
    expect(light).not.toContain('wordmark-white');
    expect(dark).toContain('brand/wordmark-white.png');
    expect(dark).not.toContain('prefers-color-scheme');
  });

  test('auto switches to dark where the client asks for it', async () => {
    const html = await email('gradient-top', 'auto');
    expect(html).toContain('@media (prefers-color-scheme: dark)');
    expect(html).toContain('content="light dark"');
    expect(html).toContain('wordmark-ink.png');
    expect(html).toContain('wordmark-white.png');
  });

  test('every look is set in system fonts, never the brand’s', async () => {
    for (const look of LOOKS) {
      const html = await email(look.id, 'auto');
      expect(html).not.toContain('@font-face');
      expect(html).not.toMatch(/CN Standard|CN Machina|GT Standard|Neue Machina/);
    }
  });
});

const partner: Partner = {
  id: 'acme',
  name: 'Acme Workspace',
  short: 'Acme',
  accent: '#338f98',
  accentDark: '#4fb0b9',
  deep: '#0d2b2f',
  tint: '#e5f1f2',
  tintDark: '#13292c',
  logo: {
    light: 'https://example.org/acme.png',
    dark: 'https://example.org/acme-white.png',
    ratio: 6,
  },
  banner: 'https://example.org/banner.jpg',
  domain: 'acme.example.org',
  support: 'help@acme.example.org',
  links: [{ label: 'Getting started', href: 'https://acme.example.org' }],
};

describe('BrandEmail for a partner', () => {
  test('ends “Acme Workspace runs on Curvenote.”, with the gray wordmark', async () => {
    const html = await render(
      <BrandEmail
        look={PARTNER_LOOKS[0]}
        scheme="light"
        assets="a"
        preview="p"
        heading="Hi"
        partner={partner}
      />,
    );
    expect(html).toContain('Acme Workspace runs on');
    expect(html).toContain('brand/wordmark-gray.png');
  });

  test('eight looks, each leading with their logo and ending “Acme Workspace runs on Curvenote”', async () => {
    expect(PARTNER_LOOKS).toHaveLength(8);
    for (const look of PARTNER_LOOKS) {
      const html = await render(
        <BrandEmail
          look={look}
          scheme="light"
          assets="https://e.org/email"
          preview="p"
          heading="Hi"
          cta={{ label: 'Go', href: 'https://x' }}
          partner={partner}
        />,
      );
      expect(html).toMatch(/acme(-white)?\.png|banner\.jpg/);
      expect(html).toContain('#338f98');
      expect(html).not.toContain('#6d32ff');
      expect(html).toContain('Acme Workspace runs on');
      expect(html).toContain('brand/wordmark-gray.png');
    }
  });
});

describe('motion and blocks', () => {
  test('a look with motion draws the moving gradient; without, the still', async () => {
    const look = lookById('gradient-top');
    const moving = await render(
      <BrandEmail look={look} scheme="light" assets="a" preview="p" heading="h" />,
    );
    const still = await render(
      <BrandEmail look={look} scheme="light" assets="a" preview="p" heading="h" motion={false} />,
    );
    expect(moving).toContain('brand/gradient.gif');
    expect(still).toContain('brand/gradient.png');
  });

  test('a quote, items, lines and a sign-off', async () => {
    const html = await render(
      <BrandEmail
        look={lookById('gradient-top')}
        scheme="light"
        assets="a"
        preview="p"
        heading="h"
        blocks={[
          { type: 'quote', author: 'Rowan', text: 'Can you check Figure 3?', href: 'https://x' },
          { type: 'items', items: [{ title: 'Faster builds', text: 'Half the time.' }] },
          {
            type: 'lines',
            rows: [{ label: 'Team plan', amount: '$125.00' }],
            total: { label: 'Paid', amount: '$125.00' },
          },
          { type: 'signoff', name: 'Jillian Hale', role: 'Product Lead' },
        ]}
      />,
    );
    for (const s of [
      'Can you check Figure 3?',
      'Faster builds',
      'Team plan',
      '$125.00',
      'Jillian Hale',
    ]) {
      expect(html).toContain(s);
    }
  });
});

describe('a code to type in', () => {
  test('is set large under the words, in no box, in every look, and not repeated in the details', async () => {
    for (const look of LOOKS) {
      const html = await render(
        <BrandEmail
          look={look}
          scheme="light"
          assets="a"
          preview="p"
          heading="Sign in"
          details={[{ label: 'Sign-in code', value: '482 913', code: true }]}
        />,
      );
      expect(html).toContain('font-size:36px');
      expect(html).not.toContain('cn-panel');
      expect(html.split('482 913').length - 1).toBe(1);
    }
  });
});

describe('details from a table', () => {
  const cell = (...children: object[]) => ({ type: 'tableCell', children });
  const row = (label: string, ...value: object[]) => ({
    type: 'tableRow',
    children: [cell({ type: 'text', value: label }), cell(...value)],
  });
  test('the first table becomes the details, and leaves the rest of the message', () => {
    const { tree, details } = splitDetails({
      type: 'root',
      children: [
        { type: 'paragraph', children: [{ type: 'text', value: 'Hi' }] },
        {
          type: 'table',
          children: [
            row('DOI', {
              type: 'strong',
              children: [{ type: 'inlineCode', value: 'https://doi.org/{{ doi }}' }],
            }),
            row('Article', { type: 'placeholder', name: 'title', fallback: null }),
            row('Link', {
              type: 'link',
              url: 'https://example.org/a',
              children: [{ type: 'text', value: 'example.org/a' }],
            }),
            row(''),
          ],
        },
      ],
    } as never);
    expect(tree.children.map((n) => n.type)).toEqual(['paragraph']);
    expect(details).toEqual([
      {
        label: 'DOI',
        value: 'https://doi.org/{{ doi }}',
        href: 'https://doi.org/{{ doi }}',
        mono: true,
        primary: true,
      },
      { label: 'Article', value: '{{ title }}' },
      { label: 'Link', value: 'example.org/a', href: 'https://example.org/a' },
    ]);
  });
});

describe('details from a definition list', () => {
  const term = (value: string) => ({ type: 'definitionTerm', children: [{ type: 'text', value }] });
  const def = (...children: object[]) => ({
    type: 'definitionDescription',
    children: [{ type: 'paragraph', children }],
  });
  test('each term a label and its definition the value; the first is the primary', () => {
    expect(
      detailsFromList({
        type: 'definitionList',
        children: [
          term('Submission'),
          def({ type: 'inlineCode', value: 'GSC-2026-0412' }),
          term('Collection'),
          def({ type: 'placeholder', name: 'site', fallback: null }),
        ],
      }),
    ).toEqual([
      { label: 'Submission', value: 'GSC-2026-0412', mono: true, primary: true },
      { label: 'Collection', value: '{{ site }}' },
    ]);
  });
});

describe('getting started links', () => {
  const guides = {
    links: [{ label: 'Using Curvenote', href: 'https://curvenote.com/docs' }],
    support: { label: 'support@curvenote.com', href: 'mailto:support@curvenote.com' },
  };
  const at = (look: string, links?: boolean, withGuides = true) =>
    render(
      <BrandEmail
        look={lookById(look)}
        scheme="light"
        assets="a"
        preview="p"
        heading="h"
        guides={withGuides ? guides : undefined}
        links={links}
      />,
    );
  test('on gray at the foot of any look when asked, and only then', async () => {
    expect(await at('gradient-top', true)).toContain('Getting started');
    expect(await at('gradient-top', true)).toContain('mailto:support@curvenote.com');
    expect(await at('gradient-top')).not.toContain('Getting started');
    expect(await at('gradient-top', true, false)).not.toContain('Getting started');
  });
});

describe('BrandEmail footer and heading', () => {
  const withFooter = (footer: { unsubscribe?: string; preferences?: string }, heading = 'Hi') =>
    render(
      <BrandEmail
        look={lookById('gradient-top')}
        assets="https://example.org/email"
        preview="Preview"
        subject="Subject"
        heading={heading}
        footer={footer}
      >
        <p>Body</p>
      </BrandEmail>,
    );

  test('an unsubscribe link alone is the email preferences link, as before', async () => {
    const html = await withFooter({ unsubscribe: 'https://example.org/u' });
    expect(html).toMatch(/href="https:\/\/example.org\/u"[^>]*>Email preferences</);
  });

  test('with a preferences link too, each says what it does', async () => {
    const html = await withFooter({
      unsubscribe: 'https://example.org/u',
      preferences: 'https://example.org/p',
    });
    expect(html).toMatch(/href="https:\/\/example.org\/p"[^>]*>Email preferences</);
    expect(html).toMatch(/href="https:\/\/example.org\/u"[^>]*>Unsubscribe</);
  });

  test('an empty heading is left out', async () => {
    expect(await withFooter({}, '')).not.toContain('<h1');
    expect(await withFooter({}, 'Hi')).toContain('<h1');
  });
});
