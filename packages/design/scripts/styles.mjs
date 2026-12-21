#!/usr/bin/env node
/**
 * Writes the design library's components with their looks in their own classes, so an app's
 * stylesheet holds the looks of only the components it uses.
 *
 * The components as pulled (registry/ui, `bun run pull`) carry only hook classes: `cn-button`,
 * `cn-button-variant-outline`, … Two styles give those hooks their Tailwind: shadcn's Nova
 * (registry/styles/style-nova.css, pulled) and what the library adds to it
 * (registry/styles/style-library.css). Loaded as CSS, every hook's rule is in every app's
 * stylesheet, whether the app shows that component or not. Instead, as shadcn builds the
 * components it publishes, this writes each hook's classes into the component in place of the
 * hook, into src/generated/ui. Tailwind then makes only the classes an app's `@source` reaches,
 * and classes several components share are made once.
 *
 * Each class a hook brings is written with the `cn:` variant (`cn:h-8`), which components.css
 * defines as a layer under the utilities. So, as when the styles were loaded in the base layer,
 * a class written in the component (`h-10`), or passed to it, wins over the styles' for the same
 * property, whatever its variants. Among the styles' classes, a later rule wins over an earlier
 * one: the library's over Nova's, and a component's over the one it's built from.
 *
 * The hooks stay in the class string, so a theme can restyle a component by its hook and the library's stylesheets can name
 * them (components.css: rules about sonner's toasts, contrast fixes).
 *
 *   bun run styles            # write src/generated/ui
 *   bun run styles -- --check # fail if src/generated/ui isn't what the styles make (CI)
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

import { extendTailwindMerge } from 'tailwind-merge';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const PACKAGE = join(dirname(fileURLToPath(import.meta.url)), '..');
const REGISTRY = join(PACKAGE, 'registry');
const OUT = join(PACKAGE, 'src', 'generated', 'ui');
/** The styles written into the components: shadcn's Nova, and what the library adds to it. */
const STYLES = ['style-nova.css', 'style-library.css'];

/** The variant the styles' classes are written with (components.css defines it). */
export const VARIANT = 'cn';

const HOOK = /^cn-[a-z0-9-]+$/;
const hasHook = (text) => /(^|\s)cn-[a-z]/.test(text);

/**
 * Two classes of the styles that set the same thing under the same variants: the later wins, as
 * `cn` merges them at run time. Except a line height and a size: in CSS a line height wins over
 * the size's own whatever their order (`--tw-leading`), so both stay.
 */
const merge = extendTailwindMerge({
  override: { conflictingClassGroups: { 'font-size': [] } },
});
const wins = (later, earlier) => merge(`${earlier} ${later}`) === later;

/**
 * A style's rules, in order: `.cn-a, .cn-b { @apply …; }`, inside upstream's `:where(:root) {`.
 * Anything else is an error, so a rule this can't write into a component isn't dropped quietly.
 */
export function parseStyle(css, name = 'style') {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const open = text.indexOf(':where(:root) {');
  if (open < 0) throw new Error(`${name}: no \`:where(:root) {\``);
  const body = text.slice(open + ':where(:root) {'.length, text.lastIndexOf('}'));
  const rules = [];
  const rule = /([^{}]+)\{([^{}]*)\}/g;
  let at = 0;
  for (let m; (m = rule.exec(body));) {
    if (body.slice(at, m.index).trim()) {
      throw new Error(`${name}: can't read "${body.slice(at, m.index).trim().slice(0, 80)}"`);
    }
    at = rule.lastIndex;
    const selectors = m[1].split(',').map((s) => s.trim());
    if (!selectors.every((s) => s.startsWith('.') && HOOK.test(s.slice(1)))) {
      throw new Error(
        `${name}: "${m[1].trim()}" isn't a list of hook classes; say it with a variant`,
      );
    }
    const classes = [];
    for (const decl of m[2].split(';').map((s) => s.trim())) {
      if (!decl) continue;
      if (!decl.startsWith('@apply ')) {
        throw new Error(`${name}: ${m[1].trim()} has "${decl.slice(0, 60)}", not @apply`);
      }
      classes.push(...decl.slice('@apply '.length).trim().split(/\s+/));
    }
    rules.push({ hooks: selectors.map((s) => s.slice(1)), classes });
  }
  if (body.slice(at).trim()) {
    throw new Error(`${name}: can't read "${body.slice(at).trim().slice(0, 80)}"`);
  }
  return rules;
}

/** `md:hover:bg-x` → { variants: ['md', 'hover'], utility: 'bg-x' }, brackets kept whole. */
export function splitVariants(cls) {
  const variants = [];
  let depth = 0;
  let at = 0;
  for (let i = 0; i < cls.length; i++) {
    const c = cls[i];
    if (c === '[' || c === '(') depth++;
    else if (c === ']' || c === ')') depth--;
    else if (c === ':' && depth === 0) {
      variants.push(cls.slice(at, i));
      at = i + 1;
    }
  }
  return { variants, utility: cls.slice(at) };
}

/**
 * `text-sm` sets a size and a line height; `text-[0.8rem]` only a size. Loaded as CSS, a rule
 * with `text-[0.8rem]` over one with `text-sm` kept `text-sm`'s line height; merged, `text-sm`
 * goes, and its line height with it. So where `text-[…]` takes the place of a named size, the
 * named size's line height is written with it.
 */
const NAMED_SIZE = /^(.*:)?text-(xs|sm|base|lg|xl|[2-9]xl)$/;
const ARBITRARY_SIZE = /^(.*:)?text-\[[^\]/]+\]$/;
export function keepLineHeight(dropped, classes) {
  const out = [...classes];
  for (const d of dropped) {
    const [, prefix = '', size] = NAMED_SIZE.exec(d) ?? [];
    if (!size) continue;
    const at = out.findIndex(
      (c) => ARBITRARY_SIZE.test(c) && (ARBITRARY_SIZE.exec(c)[1] ?? '') === prefix,
    );
    if (at < 0 || out.some((c) => c.startsWith(`${prefix}leading-`))) continue;
    out.splice(at + 1, 0, `${prefix}leading-(--text-${size}--line-height)`);
  }
  return out;
}

/**
 * At run time `cn` takes a line height out when a size comes after it (`leading-none text-sm`
 * merges to `text-sm`), though in CSS the line height still wins. So line heights go last.
 */
function leadingLast(classes) {
  const isLeading = (c) => splitVariants(c).utility.startsWith('leading-');
  return [...classes.filter((c) => !isLeading(c)), ...classes.filter(isLeading)];
}

/**
 * One class string's hooks: the classes they bring, each with its rank (its rule's place in the
 * styles, Nova's rules then the library's), merged so a later rule wins. Plus the string's own
 * classes, as written, and its hooks.
 */
export function expand(text, rules) {
  const words = text.split(/\s+/).filter(Boolean);
  const hooks = words.filter((w) => HOOK.test(w));
  const rank = new Map();
  const all = [];
  rules.forEach((r, i) => {
    if (!r.hooks.some((h) => hooks.includes(h))) return;
    for (const c of r.classes) {
      all.push(c);
      rank.set(c, i);
    }
  });
  const merged = merge(all.join(' ')).split(' ').filter(Boolean);
  const styled = keepLineHeight(
    all.filter((c) => !merged.includes(c)),
    merged,
  ).map((c) => ({ c, rank: rank.get(c) ?? -1 }));
  return {
    kept: hooks,
    styled,
    own: words.filter((w) => !HOOK.test(w)),
  };
}

/** An expansion's parts, for `render`: its hooks, the styles' classes, its own. */
function write({ kept, styled, own }) {
  return { kept, styled: styled.map((x) => x.c), own };
}

/** The class string for an expansion's parts. */
export function render({ kept, styled, own }) {
  const prefixed = leadingLast(styled).map((c) => `${VARIANT}:${c}`);
  return [...kept, ...prefixed, ...own].join(' ');
}

/**
 * `later`'s classes come after `before`'s at run time, so a later class that sets the same thing
 * under the same variants wins; loaded as CSS, the later rule won. So a class of `later` that an
 * earlier-ranked rule set is left out where `before` has a later-ranked one, and the line height
 * of a size it replaces is kept.
 */
export function yieldTo(before, later) {
  const styled = later.styled.filter((l) => !before.some((b) => b.rank > l.rank && wins(l.c, b.c)));
  const dropped = before.map((b) => b.c).filter((b) => styled.some((l) => wins(l.c, b)));
  const kept = keepLineHeight(
    dropped,
    styled.map((x) => x.c),
  );
  const rank = new Map(styled.map((x) => [x.c, x.rank]));
  return { ...later, styled: kept.map((c) => ({ c, rank: rank.get(c) ?? -1 })) };
}

function propName(name, sf) {
  return ts.isStringLiteralLike(name) ? name.text : name.getText(sf);
}

function classNameOf(el, sf) {
  return el.attributes.properties.find(
    (a) => ts.isJsxAttribute(a) && a.name.getText(sf) === 'className',
  );
}

/** A JSX element's string props: `variant="ghost"`. */
function stringProps(el, sf) {
  const props = {};
  for (const a of el.attributes.properties) {
    if (ts.isJsxAttribute(a) && a.initializer && ts.isStringLiteral(a.initializer)) {
      props[a.name.getText(sf)] = a.initializer.text;
    }
  }
  return props;
}

/**
 * The registry's components, so a class string passed to one of them (`<Label
 * className="cn-field-label …">`) can be written knowing the classes it lands after.
 */
export class Registry {
  constructor(dir, rules) {
    this.rules = rules;
    this.files = new Map();
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.tsx'))) {
      const source = readFileSync(join(dir, file), 'utf8');
      const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      this.files.set(file, { source, sf });
    }
  }

  styled(text) {
    return expand(text, this.rules).styled;
  }

  /** The file and function a tag in `file` names, if it's one of the registry's components. */
  find(file, tag) {
    const fn = (f) =>
      this.files
        .get(f)
        ?.sf.statements.find((s) => ts.isFunctionDeclaration(s) && s.name?.text === tag);
    if (fn(file)) return { file, fn: fn(file) };
    for (const s of this.files.get(file).sf.statements) {
      if (!ts.isImportDeclaration(s)) continue;
      const from = /^\.\/([\w-]+)\.js$/.exec(s.moduleSpecifier.text)?.[1];
      const names = s.importClause?.namedBindings;
      if (!from || !names || !ts.isNamedImports(names)) continue;
      if (names.elements.some((e) => e.name.text === tag) && fn(`${from}.tsx`)) {
        return { file: `${from}.tsx`, fn: fn(`${from}.tsx`) };
      }
    }
    return null;
  }

  /** The styles' classes of a cva in `file`, for the options `pick` gives (or its defaults). */
  cva(file, name, pick) {
    const { sf } = this.files.get(file);
    let call;
    const look = (n) => {
      if (
        ts.isVariableDeclaration(n) &&
        n.name.getText(sf) === name &&
        n.initializer &&
        ts.isCallExpression(n.initializer)
      ) {
        call = n.initializer;
      }
      if (!call) ts.forEachChild(n, look);
    };
    look(sf);
    if (!call) return [];
    const [base, config] = call.arguments;
    const out = ts.isStringLiteralLike(base) ? this.styled(base.text) : [];
    if (!config || !ts.isObjectLiteralExpression(config)) return out;
    const prop = (o, key) =>
      o.properties.find((p) => p.name && propName(p.name, sf) === key)?.initializer;
    const variants = prop(config, 'variants');
    const defaults = prop(config, 'defaultVariants');
    if (!variants || !ts.isObjectLiteralExpression(variants)) return out;
    for (const group of variants.properties) {
      const key = propName(group.name, sf);
      let option = pick(key);
      if (!option && defaults && ts.isObjectLiteralExpression(defaults)) {
        const d = prop(defaults, key);
        if (d && ts.isStringLiteralLike(d)) option = d.text;
      }
      const value = option && prop(group.initializer, option);
      if (value && ts.isStringLiteralLike(value)) out.push(...this.styled(value.text));
    }
    return out;
  }

  /**
   * The styles' classes a component puts on the element its `className` goes to, before
   * `className`: those of the component it renders there, then its own. `props` are the string
   * props it's given (`variant="ghost"`); one it isn't given takes its default.
   */
  classesBefore(file, fn, props = {}, depth = 0) {
    if (depth > 4) return [];
    const { sf } = this.files.get(file);
    const defaults = {};
    for (const param of fn.parameters) {
      if (!ts.isObjectBindingPattern(param.name)) continue;
      for (const el of param.name.elements) {
        if (el.initializer && ts.isStringLiteralLike(el.initializer)) {
          defaults[el.name.getText(sf)] = el.initializer.text;
        }
      }
    }
    const pick = (key) => props[key] ?? defaults[key];
    let target;
    const mentions = (m) =>
      (ts.isIdentifier(m) && m.text === 'className') ||
      (ts.isShorthandPropertyAssignment(m) && m.name.text === 'className') ||
      ts.forEachChild(m, mentions);
    const look = (n) => {
      if (target) return;
      if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
        const attr = classNameOf(n, sf);
        if (attr?.initializer && mentions(attr.initializer)) target = { el: n, attr };
      }
      ts.forEachChild(n, look);
    };
    look(fn);
    if (!target) return [];
    const out = [];
    const inner = this.find(file, target.el.tagName.getText(sf));
    if (inner) {
      out.push(...this.classesBefore(inner.file, inner.fn, stringProps(target.el, sf), depth + 1));
    }
    const walk = (n) => {
      if (ts.isStringLiteralLike(n) && !ts.isPropertyAssignment(n.parent)) {
        out.push(...this.styled(n.text));
      } else if (
        ts.isCallExpression(n) &&
        ts.isIdentifier(n.expression) &&
        n.expression.text !== 'cn'
      ) {
        const given = {};
        const arg = n.arguments[0];
        if (arg && ts.isObjectLiteralExpression(arg)) {
          for (const p of arg.properties) {
            const key = p.name && propName(p.name, sf);
            if (ts.isShorthandPropertyAssignment(p)) given[key] = pick(key);
            else if (ts.isPropertyAssignment(p) && ts.isStringLiteralLike(p.initializer)) {
              given[key] = p.initializer.text;
            }
          }
        }
        out.push(...this.cva(file, n.expression.text, (key) => given[key]));
        return;
      }
      ts.forEachChild(n, walk);
    };
    walk(target.attr.initializer);
    return out;
  }
}

/** A component's source with every class string's hooks written out. */
export function build(registry, file) {
  return apply(registry, file, buildParts(registry, file), render);
}

/** The source with each edit's parts, rendered, in place of its string. */
function apply(registry, file, edits, toText) {
  const { source } = registry.files.get(file);
  let out = source;
  const sorted = [...edits.values()].sort((a, b) => b.start - a.start);
  for (const { start, end, parts } of sorted) {
    out = out.slice(0, start) + JSON.stringify(toText(parts)) + out.slice(end);
  }
  return out;
}

/** Every class string with hooks in a component, by where it starts: its expansion's parts. */
function buildParts(registry, file) {
  const { rules } = registry;
  const { sf } = registry.files.get(file);
  const edits = new Map();
  const expanded = (node) => expand(node.text, rules);
  // cva(base, { variants }): an option's string comes after the base's at run time.
  const cva = (call) => {
    const [base, config] = call.arguments;
    if (!base || !ts.isStringLiteralLike(base) || !hasHook(base.text)) return;
    const b = expanded(base);
    edits.set(base, write(b));
    const variants =
      config &&
      ts.isObjectLiteralExpression(config) &&
      config.properties.find((p) => p.name && propName(p.name, sf) === 'variants');
    if (!variants || !ts.isObjectLiteralExpression(variants.initializer)) return;
    for (const group of variants.initializer.properties) {
      if (!ts.isObjectLiteralExpression(group.initializer)) continue;
      for (const option of group.initializer.properties) {
        const value = option.initializer;
        if (!value || !ts.isStringLiteralLike(value) || !hasHook(value.text)) continue;
        edits.set(value, write(yieldTo(b.styled, expanded(value))));
      }
    }
  };
  // <Label className="cn-field-label …">: it comes after Label's own classes at run time.
  const passed = (el) => {
    const inner = registry.find(file, el.tagName.getText(sf));
    const attr = classNameOf(el, sf);
    if (!inner || !attr?.initializer) return;
    const before = registry.classesBefore(inner.file, inner.fn, stringProps(el, sf));
    const walk = (n) => {
      if (ts.isStringLiteralLike(n) && hasHook(n.text) && !edits.has(n)) {
        edits.set(n, write(yieldTo(before, expanded(n))));
      }
      ts.forEachChild(n, walk);
    };
    walk(attr.initializer);
  };
  const visit = (node) => {
    if (ts.isCallExpression(node) && node.expression.getText(sf) === 'cva') cva(node);
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) passed(node);
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const parent = node.parent;
      const isModule = parent && (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent));
      if (!isModule && !edits.has(node) && hasHook(node.text)) {
        edits.set(node, write(expanded(node)));
      }
    } else if (ts.isTemplateExpression(node)) {
      const parts = [node.head, ...node.templateSpans.map((s) => s.literal)];
      if (parts.some((p) => hasHook(p.text))) {
        throw new Error(`${file}: a hook in a template string; write it as a plain string`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return new Map(
    [...edits].map(([node, parts]) => [
      node.getStart(sf),
      { start: node.getStart(sf), end: node.getEnd(), parts },
    ]),
  );
}

const header = (file) =>
  `// GENERATED by \`bun run styles\`: do not edit this file, the next run overwrites it.\n` +
  `// Edit packages/design/registry/ui/${file} (or registry/styles/*.css), then run \`bun run styles\` in packages/design.\n`;

const readRules = (styles) =>
  styles.flatMap((s) => parseStyle(readFileSync(join(REGISTRY, 'styles', s), 'utf8'), s));

/** Every component's source. */
export async function buildAll() {
  const registry = new Registry(join(REGISTRY, 'ui'), readRules(STYLES));
  const prettier = await import('prettier');
  const config = (await prettier.resolveConfig(join(OUT, 'button.tsx'))) ?? {};
  const files = new Map();
  for (const file of registry.files.keys()) {
    const built = header(file) + build(registry, file);
    files.set(file, await prettier.format(built, { ...config, filepath: join(OUT, file) }));
  }
  return files;
}

/** Writes src/generated/ui, or with `check` only says what's out of date. */
export async function writeAll(check = false) {
  const files = await buildAll();
  const stale = [];
  // Everything in src/generated/ui is this script's: a file it doesn't write is removed.
  const existing = existsSync(OUT) ? readdirSync(OUT) : [];
  for (const [file, text] of files) {
    const target = join(OUT, file);
    if (existsSync(target) && readFileSync(target, 'utf8') === text) continue;
    stale.push(file);
    if (!check) writeFileSync(target, text);
  }
  for (const file of existing.filter((f) => !files.has(f))) {
    stale.push(file);
    if (!check) rmSync(join(OUT, file));
  }
  if (check) {
    if (!stale.length) return 'src/generated/ui is up to date';
    throw new Error(
      `src/generated/ui is out of date with registry/ (${stale.join(', ')}): run \`bun run styles\` in packages/design`,
    );
  }
  return `wrote ${stale.length} of ${files.size} components into src/generated/ui`;
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    console.log(await writeAll(process.argv.includes('--check')));
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
