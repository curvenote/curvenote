#!/usr/bin/env node
/**
 * Pulls shadcn/ui from its GitHub repository (https://github.com/shadcn-ui/ui), at the commit
 * pinned in ./ref.mjs, the way its docs use it today:
 *
 * - the base components (`apps/v4/registry/bases/radix/ui`) into registry/ui, with their
 *   hooks and highlighter (into src/hooks and src/lib). They carry only hook classes
 *   (`cn-button`, `cn-button-variant-…`).
 * - the Nova style (`apps/v4/registry/styles/style-nova.css`), the look shadcn's docs show,
 *   which gives those classes their Tailwind, into registry/styles/style-nova.css.
 * - `shadcn/tailwind.css` (the variants and utilities they use) into src/styles/shadcn.css.
 *
 * What the library adds to Nova is a style of its own (registry/styles/style-library.css), so a
 * pull brings upstream's changes and keeps it. Then `bun run styles` (scripts/styles.mjs, run at the end) writes the components
 * with both styles' classes into src/generated/ui.
 *
 * Only imports are rewritten, for this package (Node16 resolution wants `.js`), and each
 * `<IconPlaceholder lucide="…" />` (which shadcn's CLI swaps for your icon library) becomes
 * that lucide icon.
 *
 *   bun run pull                 # components that aren't here yet, and the stylesheets
 *   bun run pull -- badge tabs   # just these components (and the stylesheets)
 *   bun run pull -- --force      # every component again, losing the changes listed in LOCAL
 *   bun run pull -- --ref <sha>  # from another commit (then update ref.mjs to keep it)
 *
 * Run prettier on registry/ui afterwards (then `bun run styles` again), and add a new component
 * to src/index.ts.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { REF, REPO } from './ref.mjs';

const BASE = 'apps/v4/registry/bases/radix';

/** Changed here, so kept unless named or --force. Re-apply the change after pulling one. */
export const LOCAL = {
  'navigation-menu.tsx':
    "drops upstream's `origin-top-center` from the viewport: not a Tailwind class, so it did nothing",
  'dropdown-menu.tsx': "passes a `container` to its content's portal, so it can be drawn in place",
  'menubar.tsx': "passes a `container` to its content's portal, so it can be drawn in place",
  'alert-dialog.tsx': "passes a `container` to its content's portal, so it can be drawn in place",
  'dialog.tsx': "passes a `container` to its content's portal, so it can be drawn in place",
  'drawer.tsx': "passes a `container` to its content's portal, so it can be drawn in place",
  'hover-card.tsx': "passes a `container` to its content's portal, so it can be drawn in place",
  'popover.tsx': "passes a `container` to its content's portal, so it can be drawn in place",
  'sheet.tsx': "passes a `container` to its content's portal, so it can be drawn in place",
  'tooltip.tsx': "passes a `container` to its content's portal, so it can be drawn in place",
  'alert.tsx': 'adds the `success`, `info` and `warning` variants (styled in style-library.css)',
  'button.tsx': 'adds the `primary` and `tertiary` variants (styled in style-library.css)',
  'pagination.tsx':
    "adds `asChild` to `PaginationLink`, so a router link gets the link's classes and attributes; Previous and Next leave it out, their children are fixed",
  'sonner.tsx':
    "takes `theme` as a prop instead of reading next-themes, shows the library's `Spinner` while loading (so a theme's, with `SpinnerProvider`), and adds `ToastSpecimen`",
  'bubble.tsx':
    "adds the `suggestion` variant, Figma's Suggestion bubble (styled in style-library.css)",
  'toggle.tsx':
    "adds the `xs` size, Figma's Extra small (styled in style-library.css), and a `tooltip` prop that keeps the toggle's `on`/`off` (lib/toggle-tooltip.tsx)",
  'toggle-group.tsx':
    "adds a `tooltip` prop to `ToggleGroupItem` that keeps the item's `on`/`off` (lib/toggle-tooltip.tsx)",
  'sidebar.tsx':
    'adds `cookieName` and `keyboardShortcut` to `SidebarProvider` (lib/sidebar-cookie.ts), and folds an uncontrolled sidebar that has `onOpenChange`',
  'spinner.tsx':
    "uses lucide's Loader2Icon for the icon placeholder, and adds `SpinnerProvider`, through which a theme gives its own spinner",
  'highlighter.tsx':
    "colors code with Curvenote's syntax tokens (lib/syntax-theme.ts), not GitHub's light and dark themes",
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const REGISTRY = join(dirname(fileURLToPath(import.meta.url)), '..', 'registry');

const args = process.argv.slice(2);
const force = args.includes('--force');
const refAt = args.indexOf('--ref');
const ref = refAt >= 0 ? args[refAt + 1] : REF;
const names = args.filter((a, i) => !a.startsWith('--') && i !== refAt + 1);

async function list(path) {
  const res = await fetch(`https://api.github.com/repos/${REPO}/contents/${path}?ref=${ref}`);
  if (!res.ok) throw new Error(`${path}: ${res.status} from GitHub`);
  return (await res.json())
    .map((f) => f.name)
    .filter((n) => /\.tsx?$/.test(n) && !n.startsWith('_'));
}

async function raw(path) {
  const res = await fetch(`https://raw.githubusercontent.com/${REPO}/${ref}/${path}`);
  if (!res.ok) throw new Error(`${path}: ${res.status} from GitHub`);
  return res.text();
}

/** The end of a JSX tag that starts at `from`: the `>` outside quotes and braces. */
function tagEnd(source, from) {
  let depth = 0;
  let quote = null;
  for (let i = from; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return i;
  }
  throw new Error('unterminated JSX tag');
}

/** `<IconPlaceholder lucide="ChevronDownIcon" tabler=… className=… />` → `<ChevronDownIcon className=… />`. */
export function lucideIcons(source) {
  const icons = new Set();
  let out = '';
  let at = 0;
  for (;;) {
    const start = source.indexOf('<IconPlaceholder', at);
    if (start < 0) break;
    const end = tagEnd(source, start + 1);
    const tag = source.slice(start, end + 1);
    const icon = /\slucide="(\w+)"/.exec(tag)?.[1];
    if (!icon) throw new Error(`no lucide icon in ${tag}`);
    icons.add(icon);
    const rest = tag
      .slice('<IconPlaceholder'.length)
      .replace(/\s+(lucide|tabler|hugeicons|phosphor|remixicon)="[^"]*"/g, '');
    out += source.slice(at, start) + `<${icon}${rest}`;
    at = end + 1;
  }
  if (!icons.size) return source;
  out += source.slice(at);
  return out.replace(
    /import \{ IconPlaceholder \} from "[^"]+"\n/,
    `import { ${[...icons].sort().join(', ')} } from "lucide-react"\n`,
  );
}

/**
 * Imports for a file in src/<dir>: components in src/generated/ui (written there from
 * registry/ui, two levels down too), the rest one level down.
 */
function rewrite(source, dir) {
  const up = dir === 'ui' ? '../..' : '..';
  const ui = dir === 'ui' ? '.' : `${up}/generated/ui`;
  return lucideIcons(source)
    .replace(/^"use client"\n\n?/, '')
    .replace(/from "cn"/g, `from "${up}/lib/utils.js"`)
    .replace(/from "@\/registry\/bases\/radix\/ui\/([\w-]+)"/g, `from "${ui}/$1.js"`)
    .replace(/from "@\/registry\/bases\/radix\/hooks\/([\w-]+)"/g, `from "${up}/hooks/$1.js"`)
    .replace(/from "@\/registry\/bases\/radix\/lib\/([\w-]+)"/g, `from "${up}/lib/$1.js"`);
}

async function pull(kind, dir, keep = []) {
  const out = dir === 'ui' ? join(REGISTRY, 'ui') : join(ROOT, dir);
  mkdirSync(out, { recursive: true });
  const files = (await list(`${BASE}/${kind}`)).filter((f) => !keep.includes(f));
  const wanted = names.length
    ? files.filter((f) => names.includes(f.replace(/\.tsx?$/, '')))
    : files;
  for (const file of wanted) {
    const target = join(out, file);
    const named = names.includes(file.replace(/\.tsx?$/, ''));
    if (existsSync(target) && !force && !named) continue;
    writeFileSync(target, rewrite(await raw(`${BASE}/${kind}/${file}`), dir));
    console.log(
      `pulled  ${dir === 'ui' ? 'registry/ui' : dir}/${file}${LOCAL[file] ? `  (re-apply: ${LOCAL[file]})` : ''}`,
    );
  }
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  await pull('ui', 'ui');
  await pull('hooks', 'hooks');
  // Our utils.ts is our own `cn`; upstream's re-exports the docs app's.
  await pull('lib', 'lib', ['utils.ts']);

  const header = (path) =>
    `/* From ${REPO}@${ref.slice(0, 7)}, ${path}. Pulled; don't edit: the library's changes go in style-library.css. */\n`;

  // The variants and utilities the components use (`data-open:`, `scroll-fade-b`, `shimmer`, …).
  writeFileSync(
    join(ROOT, 'styles', 'shadcn.css'),
    header('packages/shadcn/src/tailwind.css') + (await raw('packages/shadcn/src/tailwind.css')),
  );
  console.log('pulled  styles/shadcn.css');

  // Nova, the style the docs show. Upstream scopes it to `.style-nova`; here it's the only
  // style, so it applies everywhere, at the same specificity (`:where(:root) .cn-button`).
  const nova = await raw('apps/v4/registry/styles/style-nova.css');
  if (!nova.startsWith('.style-nova {')) {
    throw new Error('style-nova.css no longer starts with .style-nova');
  }
  writeFileSync(
    join(REGISTRY, 'styles', 'style-nova.css'),
    header('apps/v4/registry/styles/style-nova.css') +
      nova.replace(/^\.style-nova \{/, ':where(:root) {'),
  );
  console.log('pulled  registry/styles/style-nova.css');
  console.log(`from ${REPO}@${ref.slice(0, 7)}`);

  // The components with both styles' classes written in (src/generated/ui).
  const { writeAll } = await import('./styles.mjs');
  console.log(await writeAll());
}
