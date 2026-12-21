import type { CSSProperties, ReactNode } from 'react';
import { Heading, Hr, Img, Link, Section, Text } from '@react-email/components';
import type { Root } from 'mdast';
import { textOf, toEmailTree } from './simplify.js';

/** How the content looks: inline styles, since email clients ignore stylesheets. */
export type EmailStyles = {
  paragraph: CSSProperties;
  heading2: CSSProperties;
  heading3: CSSProperties;
  link: CSSProperties;
  code: CSSProperties;
  image: CSSProperties;
  figure: CSSProperties;
  caption: CSSProperties;
  list: CSSProperties;
  listItem: CSSProperties;
  quote: CSSProperties;
  rule: CSSProperties;
};

/** Sharp, quiet defaults: 15px text, an indigo link, figures with a caption beneath. */
export const defaultStyles: EmailStyles = {
  paragraph: { fontSize: 15, lineHeight: '24px', color: '#18181b', margin: '0 0 16px' },
  heading2: { fontSize: 20, lineHeight: '28px', color: '#09090b', margin: '24px 0 12px' },
  heading3: { fontSize: 17, lineHeight: '24px', color: '#09090b', margin: '20px 0 8px' },
  link: { color: '#4f46e5', textDecoration: 'underline' },
  code: {
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: 13,
    background: '#f4f4f5',
    padding: '1px 4px',
  },
  image: { display: 'block', maxWidth: '100%', height: 'auto', border: '1px solid #e4e4e7' },
  figure: { margin: '8px 0 20px' },
  caption: { fontSize: 13, lineHeight: '20px', color: '#71717a', margin: '8px 0 0' },
  list: { fontSize: 15, lineHeight: '24px', color: '#18181b', margin: '0 0 16px', paddingLeft: 24 },
  listItem: { margin: '0 0 4px' },
  quote: { borderLeft: '3px solid #d4d4d8', paddingLeft: 16, margin: '0 0 16px', color: '#3f3f46' },
  rule: { borderColor: '#e4e4e7', margin: '24px 0' },
};

export type EmailContentProps = {
  /** The content: any mdast; what an email can't hold is flattened to text. */
  tree: Root;
  /** Turns an image's stored `src` into an absolute URL an email client can load. */
  resolveSrc?: (src: string) => string;
  /** Applied to every run of text, after placeholders are filled. */
  fill?: (text: string) => string;
  /**
   * Values for `{{ name }}` placeholders (Jinja-style, as the WYSIWYG editor writes them;
   * `{{ name | default("…") }}` gives a fallback). A missing or empty value is the
   * fallback, or nothing.
   */
  values?: Record<string, string | null | undefined>;
  /**
   * How a placeholder is written instead of from `values`: for a mail service that fills
   * them itself (Resend's `{{{FIRST_NAME|there}}}`). Return `undefined` to use `values`.
   */
  placeholder?: (name: string, fallback: string | null) => string | undefined;
  /** False for text that has no placeholders and must be drawn as written, such as a user's message. */
  placeholders?: boolean;
  /** Overrides for {@link defaultStyles}. */
  styles?: Partial<EmailStyles>;
};

type AnyNode = { type: string; value?: unknown; children?: AnyNode[]; [key: string]: unknown };

type Ctx = {
  resolveSrc: (src: string) => string;
  fill: (text: string) => string;
  s: EmailStyles;
};

/** `{{ name }}` / `{{ name | default("…") }}`, as `@curvenote/wysiwyg` writes them (the
 *  quotes straight or curly: a Markdown parser's smart quotes make them curly). */
export const PLACEHOLDER_PATTERN =
  /\{\{\s*([A-Za-z_][\w.]*)\s*(?:\|\s*default\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|“([^”]*)”|‘([^’]*)’)\s*\)\s*)?\}\}/g;

/** `text` with its placeholders filled. */
export function fillPlaceholders(
  text: string,
  values: Record<string, string | null | undefined> = {},
  placeholder?: (name: string, fallback: string | null) => string | undefined,
): string {
  if (!text.includes('{{')) return text;
  return text.replace(
    PLACEHOLDER_PATTERN,
    (_m, name: string, ...quoted: (string | undefined)[]) => {
      // Straight or curly, double or single: whichever matched.
      const raw = quoted.slice(0, 4).find((q) => typeof q === 'string');
      const fallback = raw == null ? null : raw.replace(/\\(.)/g, '$1');
      const custom = placeholder?.(name, fallback);
      if (custom !== undefined) return custom;
      const value = values[name];
      return value ? value : (fallback ?? '');
    },
  );
}

const str = (v: unknown) => (typeof v === 'string' ? v : undefined);

function image(node: AnyNode, ctx: Ctx, key: number | string) {
  const src = str(node.url) ?? '';
  if (!src) return null;
  // A percentage width is of the email's column; pixels are capped by `maxWidth`.
  const width = str(node.width);
  return (
    <Img
      key={key}
      src={ctx.resolveSrc(src)}
      alt={str(node.alt) ?? str(node.title) ?? ''}
      style={{ ...ctx.s.image, ...(width ? { width } : { width: '100%' }) }}
    />
  );
}

function inline(nodes: AnyNode[] | undefined, ctx: Ctx): ReactNode[] {
  return (nodes ?? []).map((node, i) => {
    switch (node.type) {
      case 'text':
        return ctx.fill(str(node.value) ?? '');
      case 'strong':
        return <strong key={i}>{inline(node.children, ctx)}</strong>;
      case 'emphasis':
        return <em key={i}>{inline(node.children, ctx)}</em>;
      case 'underline':
        return <u key={i}>{inline(node.children, ctx)}</u>;
      case 'delete':
        return <s key={i}>{inline(node.children, ctx)}</s>;
      case 'superscript':
        return <sup key={i}>{inline(node.children, ctx)}</sup>;
      case 'subscript':
        return <sub key={i}>{inline(node.children, ctx)}</sub>;
      case 'smallcaps':
        return (
          <span key={i} style={{ fontVariant: 'small-caps' }}>
            {inline(node.children, ctx)}
          </span>
        );
      case 'inlineCode':
        return (
          <code key={i} style={ctx.s.code}>
            {str(node.value)}
          </code>
        );
      case 'link':
        return (
          <Link key={i} href={ctx.resolveSrc(str(node.url) ?? '')} style={ctx.s.link}>
            {inline(node.children, ctx)}
          </Link>
        );
      case 'break':
        return <br key={i} />;
      case 'image':
        return image(node, ctx, i);
      default:
        return ctx.fill(textOf(node));
    }
  });
}

/** A paragraph that is only an image (and whitespace) is drawn as a block image. */
const loneImage = (node: AnyNode) => {
  const kids = (node.children ?? []).filter((k) => !(k.type === 'text' && !str(k.value)?.trim()));
  return kids.length === 1 && kids[0]!.type === 'image' ? kids[0]! : null;
};

function block(node: AnyNode, ctx: Ctx, key: number | string): ReactNode {
  switch (node.type) {
    case 'paragraph': {
      const img = loneImage(node);
      if (img)
        return (
          <Section key={key} style={ctx.s.figure}>
            {image(img, ctx, 0)}
          </Section>
        );
      return (
        <Text key={key} style={ctx.s.paragraph}>
          {inline(node.children, ctx)}
        </Text>
      );
    }
    case 'heading': {
      const depth = typeof node.depth === 'number' ? node.depth : 2;
      return (
        <Heading
          key={key}
          as={depth <= 2 ? 'h2' : 'h3'}
          style={depth <= 2 ? ctx.s.heading2 : ctx.s.heading3}
        >
          {inline(node.children, ctx)}
        </Heading>
      );
    }
    case 'image':
      return (
        <Section key={key} style={ctx.s.figure}>
          {image(node, ctx, 0)}
        </Section>
      );
    case 'container': {
      const kids = node.children ?? [];
      const caption = kids.find((k) => k.type === 'caption' || k.type === 'legend');
      return (
        <Section key={key} style={ctx.s.figure}>
          {kids.filter((k) => k.type === 'image').map((k, i) => image(k, ctx, i))}
          {caption
            ? (caption.children ?? []).map((p, i) => (
                <Text key={`c${i}`} style={ctx.s.caption}>
                  {inline(p.children ?? [p], ctx)}
                </Text>
              ))
            : null}
        </Section>
      );
    }
    case 'list': {
      const Tag = node.ordered ? 'ol' : 'ul';
      return (
        <Tag key={key} style={ctx.s.list}>
          {(node.children ?? []).map((item, i) => (
            <li key={i} style={ctx.s.listItem}>
              {(item.children ?? []).map((child, j) =>
                // A list item's paragraphs read as its text, without a paragraph's margin.
                child.type === 'paragraph' ? (
                  <span key={j}>
                    {j > 0 ? <br /> : null}
                    {inline(child.children, ctx)}
                  </span>
                ) : (
                  block(child, ctx, j)
                ),
              )}
            </li>
          ))}
        </Tag>
      );
    }
    case 'blockquote': {
      const kids = node.children ?? [];
      // The quote's own margin is the space after it: its last block adds none of its own.
      const last = {
        ...ctx,
        s: {
          ...ctx.s,
          paragraph: { ...ctx.s.paragraph, margin: 0 },
          list: { ...ctx.s.list, margin: 0 },
        },
      };
      return (
        <Section key={key} style={ctx.s.quote}>
          {kids.map((child, i) => block(child, i === kids.length - 1 ? last : ctx, i))}
        </Section>
      );
    }
    case 'thematicBreak':
      return <Hr key={key} style={ctx.s.rule} />;
    default: {
      const text = textOf(node).trim();
      return text ? (
        <Text key={key} style={ctx.s.paragraph}>
          {ctx.fill(text)}
        </Text>
      ) : null;
    }
  }
}

/**
 * The content of an email, from our mdast, as React Email components: put it inside your
 * email's layout. Unsupported nodes are flattened to text first ({@link toEmailTree}).
 */
export function EmailContent({
  tree,
  resolveSrc,
  fill,
  values,
  placeholder,
  placeholders = true,
  styles,
}: EmailContentProps) {
  const after = fill ?? ((text: string) => text);
  const ctx: Ctx = {
    resolveSrc: resolveSrc ?? ((src) => src),
    fill: (text) => after(placeholders ? fillPlaceholders(text, values, placeholder) : text),
    s: { ...defaultStyles, ...styles },
  };
  const simple = toEmailTree(tree);
  return <>{(simple.children as AnyNode[]).map((node, i) => block(node, ctx, i))}</>;
}
