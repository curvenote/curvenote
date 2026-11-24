import type { Root, RootContent } from 'mdast';
import { textOf } from '../simplify.js';
import type { Detail } from './brand-email.js';

type AnyNode = { type: string; value?: unknown; children?: AnyNode[]; [key: string]: unknown };

/** Every node in `node`, itself first. */
function* walk(node: AnyNode): Generator<AnyNode> {
  yield node;
  for (const child of node.children ?? []) yield* walk(child);
}

/**
 * A message's details from a two-column table, as an editor writes one: each row a label and
 * its value. The value's first link is where it goes (or the value itself, if it's a URL); code
 * in it sets it in monospace (an identifier); bold makes it the one the message is about
 * (`primary`). Rows with nothing in them are left out.
 */
export function detailsFromTable(table: AnyNode): Detail[] {
  return (table.children ?? []).flatMap((row) => {
    const [labelCell, valueCell] = row.children ?? [];
    return detail(labelCell, valueCell);
  });
}

/**
 * A message's details from a definition list, as an editor writes one: each term a label and
 * its definition the value, read as in {@link detailsFromTable}. The first is the one the
 * message is about, unless another is bold.
 */
export function detailsFromList(list: AnyNode): Detail[] {
  const kids = list.children ?? [];
  const details = kids.flatMap((term, i) => {
    if (term.type !== 'definitionTerm') return [];
    const next = kids[i + 1];
    return detail(term, next?.type === 'definitionDescription' ? next : undefined);
  });
  if (details.length && !details.some((d) => d.primary)) details[0]!.primary = true;
  return details;
}

/** One detail from its label's node and its value's: see {@link detailsFromTable}. */
function detail(labelNode?: AnyNode, valueNode?: AnyNode): Detail[] {
  const label = labelNode ? textOf(labelNode).trim() : '';
  const value = valueNode ? textOf(valueNode).trim() : '';
  if (!label && !value) return [];
  const inside = valueNode ? [...walk(valueNode)] : [];
  const link = inside.find((n) => n.type === 'link');
  const url = typeof link?.url === 'string' ? link.url : undefined;
  const out: Detail = { label, value };
  // A URL on its own, placeholders and all (`https://doi.org/{{ doi }}`).
  const bare = /^https?:\/\/\S+$/.test(value.replace(/\{\{[^}]*\}\}/g, 'x'));
  const href = url ?? (bare ? value : undefined);
  if (href) out.href = href;
  if (inside.some((n) => n.type === 'inlineCode')) out.mono = true;
  if (inside.some((n) => n.type === 'strong')) out.primary = true;
  return [out];
}

/**
 * The first definition list (or table) in a message, lifted out as its details
 * ({@link detailsFromList}, {@link detailsFromTable}), so the look draws them in its own style
 * (small bold labels, a panel, a big identifier or a line each), and the rest of the message
 * without it.
 */
export function splitDetails(tree: Root): { tree: Root; details: Detail[] } {
  const index = tree.children.findIndex(
    (node) => (node.type as string) === 'definitionList' || node.type === 'table',
  );
  if (index < 0) return { tree, details: [] };
  const found = tree.children[index] as unknown as AnyNode;
  const children: RootContent[] = tree.children.filter((_, i) => i !== index);
  const details = found.type === 'table' ? detailsFromTable(found) : detailsFromList(found);
  return { tree: { ...tree, children }, details };
}
