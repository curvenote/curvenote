import type { Paragraph, PhrasingContent, Root, RootContent } from 'mdast';

/**
 * What an email can hold. Everything here is rendered by `EmailContent`; anything else in
 * a tree is flattened to its text by {@link toEmailTree} first, so an email never breaks
 * on a table, a callout or a bit of math.
 */
export const EMAIL_BLOCKS = [
  'paragraph',
  'heading',
  'list',
  'listItem',
  'blockquote',
  'thematicBreak',
  'image',
  'container',
  'caption',
] as const;

export const EMAIL_INLINES = [
  'text',
  'strong',
  'emphasis',
  'underline',
  'delete',
  'superscript',
  'subscript',
  'smallcaps',
  'inlineCode',
  'link',
  'break',
  'image',
  // remyst's `{{ name }}` (`syntax.placeholders`), filled by `values`.
  'placeholder',
] as const;

const blocks = new Set<string>(EMAIL_BLOCKS);
const inlines = new Set<string>(EMAIL_INLINES);

type AnyNode = { type: string; value?: unknown; children?: AnyNode[]; [key: string]: unknown };

/** The text a node reads as: its value, or its children's, joined. */
export function textOf(node: AnyNode): string {
  if (typeof node.value === 'string') return node.value;
  // As written, so the text it's flattened into still fills it.
  if (node.type === 'placeholder') {
    const name = typeof node.name === 'string' ? node.name : '';
    const fallback = typeof node.fallback === 'string' ? node.fallback : null;
    return fallback
      ? `{{ ${name} | default("${fallback.replace(/["\\]/g, (c) => `\\${c}`)}") }}`
      : `{{ ${name} }}`;
  }
  if (node.type === 'image') return typeof node.alt === 'string' ? node.alt : '';
  if (node.type === 'break') return '\n';
  return (node.children ?? []).map(textOf).join('');
}

const paragraph = (text: string): Paragraph => ({
  type: 'paragraph',
  children: [{ type: 'text', value: text }],
});

/** A block an email can't hold, as paragraphs of its text (or nothing, if it has none). */
function flattenBlock(node: AnyNode): RootContent[] {
  // A block whose children are blocks keeps them, simplified (a callout's paragraphs).
  const kids = node.children ?? [];
  if (kids.length && kids.every((k) => !inlines.has(k.type) && typeof k.value !== 'string')) {
    return kids.flatMap(simplifyBlock);
  }
  const text = textOf(node).trim();
  return text ? text.split(/\n\s*\n/).map(paragraph) : [];
}

function simplifyInline(node: AnyNode): PhrasingContent[] {
  if (inlines.has(node.type)) {
    if (!node.children) return [node as unknown as PhrasingContent];
    return [{ ...node, children: node.children.flatMap(simplifyInline) } as PhrasingContent];
  }
  const text = textOf(node);
  return text ? [{ type: 'text', value: text }] : [];
}

function simplifyBlock(node: AnyNode): RootContent[] {
  if (!blocks.has(node.type)) return flattenBlock(node);
  // Only figures are containers an email can draw; a table's is flattened.
  if (node.type === 'container' && node.kind !== 'figure') return flattenBlock(node);
  if (node.type === 'paragraph' || node.type === 'heading') {
    return [{ ...node, children: (node.children ?? []).flatMap(simplifyInline) } as RootContent];
  }
  if (!node.children) return [node as unknown as RootContent];
  return [{ ...node, children: node.children.flatMap(simplifyBlock) } as RootContent];
}

/**
 * A tree with only what an email can hold: supported nodes kept, everything else turned
 * into its text (blocks into paragraphs, inlines into text). Pure; returns a new tree.
 */
export function toEmailTree(tree: Root): Root {
  return { ...tree, children: (tree.children as AnyNode[]).flatMap(simplifyBlock) };
}
