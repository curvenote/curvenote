/* eslint-disable import/no-extraneous-dependencies */
/**
 * Where route handlers live, and what each exported `loader` and `action` calls.
 *
 * Shared by the tests that read route source, such as
 * app/routes/api/job-handshake-routes.test.ts. It reads the TypeScript syntax tree only; nothing is
 * compiled or imported. Submodule extensions may be absent (CI without the private submodules):
 * missing directories are skipped.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/** The repository root: this file is in platform/scms/tests/guards/. */
export const CURVENOTE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../..',
);

/** Directories under `curvenote/` whose subdirectories match `pattern` (one `*` per segment). */
export function expand(pattern: string): string[] {
  return pattern.split('/').reduce<string[]>(
    (bases, segment) =>
      bases.flatMap((base) => {
        const dir = path.join(CURVENOTE_DIR, base);
        if (segment !== '*') return [path.join(base, segment)];
        if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
        return readdirSync(dir)
          .filter((name) => statSync(path.join(dir, name)).isDirectory())
          .map((name) => path.join(base, name));
      }),
    [''],
  );
}

/** The patterns `handlerRoots` expands, relative to `curvenote/`. */
export const HANDLER_ROOT_PATTERNS = [
  'platform/scms/app/routes',
  'ee/sites/src',
  'extensions/*/packages/*/src',
  'extensions/plugins/*/src',
];

/** Route modules outside the handler roots: the app root's loader runs on every page. */
export const HANDLER_FILES = ['platform/scms/app/root.tsx'];

/** Where route handlers can live. Missing directories (absent submodules) are skipped. */
export function handlerRoots(): string[] {
  return HANDLER_ROOT_PATTERNS.flatMap((pattern) =>
    pattern.includes('*') ? expand(pattern) : [pattern],
  ).filter((rel) => existsSync(path.join(CURVENOTE_DIR, rel)));
}

/**
 * Directories that hold no source: dependencies, build and framework output, coverage reports and
 * deploy trees. The scans never walk into them.
 */
export const NOT_SOURCE_DIRS: ReadonlySet<string> = new Set([
  'node_modules',
  'dist',
  'build',
  '_build',
  '.react-router',
  '.deploy',
  '.turbo',
  '.cache',
  'coverage',
  '__tests__',
]);

const sourceFilesCache = new Map<string, readonly string[]>();

function walkSourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (NOT_SOURCE_DIRS.has(name)) return [];
      return walkSourceFiles(full);
    }
    if (!/\.(m?[jt]sx?)$/.test(name)) return [];
    if (/\.(test|spec)\.[jt]sx?$/.test(name)) return [];
    return [full];
  });
}

/**
 * Every non-test source file under `dir` (absolute), skipping `NOT_SOURCE_DIRS`. Walked once per
 * test process: the guards in one file share the listing.
 */
export function sourceFiles(dir: string): string[] {
  let files = sourceFilesCache.get(dir);
  if (!files) {
    files = walkSourceFiles(dir);
    sourceFilesCache.set(dir, files);
  }
  return [...files];
}

const textCache = new Map<string, string>();

/** A source file's text (absolute path), read once per test process. */
export function sourceText(file: string): string {
  let text = textCache.get(file);
  if (text === undefined) {
    text = readFileSync(file, 'utf8');
    textCache.set(file, text);
  }
  return text;
}

/** Each file's text, read once per process: for a guard's `beforeAll`. */
export function readSources(files: readonly string[]): Map<string, string> {
  return new Map(files.map((file) => [file, sourceText(file)]));
}

/** Generous: a guard's whole-tree read or parse runs once, in a `beforeAll`, on slow runners too. */
export const SCAN_TIMEOUT_MS = 120_000;

/** A path relative to `curvenote/`, with forward slashes. */
export function relToCurvenote(file: string) {
  return path.relative(CURVENOTE_DIR, file).split(path.sep).join('/');
}

export type RouteHandler = { file: string; handler: 'loader' | 'action'; calls: Set<string> };

export type RouteTier = 'scoped' | 'machine' | 'signed-in' | 'public' | 'trivial';

/**
 * The core gates that check a scope, a role or resource access before the handler runs. Extension
 * wrappers are found by scanning (EXTENSION_WRAPPERS), never named here.
 */
export const CORE_SCOPED_WRAPPERS: readonly string[] = [
  'withAppScopedContext',
  'withAppAdminContext',
  // The admin gate, then the screen's scopes; with `[]` it is still the admin gate
  'withAppSystemContext',
  'withAppPlatformAdminContext',
  'withAppSiteContext',
  'withAPISiteContext',
  'withSecureSiteContext',
  'withAppWorkContext',
  'withAPIWorkContext',
  'withSecureWorkContext',
  'withAPISubmissionContext',
  'withAppSubmissionContext',
  'withScopedSubmissionContext',
  'withCurvenoteSubmissionContext',
  'withCurvenoteSubmissionReadSiteContext',
  'withCurvenoteWorkContext',
  'withSecureContext',
];

/**
 * Gates that check only that someone is signed in (a session, or a CLI token or handshake).
 * `withAPIWorkerContext` is `withAPISecureContext`, or a verified job token on a route
 * that opted in, whose grants the handler checks inline (`requireJobGrant`).
 */
export const SIGNED_IN_WRAPPERS: readonly string[] = [
  'withAppContext',
  'withAPISecureContext',
  'withAPIWorkerContext',
];

/**
 * The callee name the scan records for a scoped gate given an empty scope list (`[]`): every
 * wrapper still needs a signed-in user, but no scope is checked, so it counts as a signed-in gate.
 */
export const GATE_WITHOUT_SCOPES = '<scoped gate with no scopes>';

/**
 * Scoped gates that check a scope of their own whatever list they are given: `withAppSystemContext`
 * checks `system:admin` before the list, so `[]` keeps it a scoped gate.
 *
 * This list holds only while that check does. Without it, `withAppSystemContext(args, [])` would
 * check no scope, and every route that calls it with `[]` would need its screen's scope, or be read
 * as the signed-in gate it then is.
 */
export const GATES_SCOPED_WITHOUT_A_LIST: readonly string[] = ['withAppSystemContext'];

/** Checks a handler makes itself after a signed-in gate or `withContext`. */
export const INLINE_CHECKS: readonly string[] = [
  'userHasScope',
  'userHasScopes',
  'userHasSiteScope',
  'userHasSiteScopes',
  'userHasWorkScope',
  'userCanSubmitToSite',
  'canReadJob',
  'canUpdateJob',
  'assertCanCommitToCdnKey',
  'authorize',
  'requireJobGrant',
  // Scope helpers that throw (src/backend/scopes.require.server.ts)
  'requireScopes',
  'requireSiteScope',
  'requireWorkScope',
];

/** Verifiers for machine credentials (cron, internal endpoint and job tokens, bearer secrets). */
export const MACHINE_VERIFIERS: readonly string[] = [
  'verifyCronRequest',
  'verifyEndpointScopedHandshake',
  'verifyBearerSecret',
  'verifyHandshakeToken',
  'renewJobTokenForRequest',
  'verifyJobTokenFromRequest',
  // Verifies a Google identity token (verifyPlatformIdentityToken) before it mints
  'handleTokenExchange',
];

/** Whether `expression` is an empty array literal (`[]`, possibly `[] as string[]`). */
function isEmptyArray(expression: ts.Expression): boolean {
  let inner = expression;
  while (ts.isAsExpression(inner) || ts.isParenthesizedExpression(inner)) inner = inner.expression;
  return ts.isArrayLiteralExpression(inner) && inner.elements.length === 0;
}

function parse(file: string, text: string) {
  const kind =
    file.endsWith('.tsx') || file.endsWith('.jsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
}

function hasExportModifier(node: ts.Node) {
  const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return !!modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
}

function hasDefaultModifier(node: ts.Node) {
  const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return !!modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword);
}

/** Top-level functions and variables of a module, by name: what a handler may delegate to. */
function localDeclarations(source: ts.SourceFile): Map<string, ts.Node> {
  const found = new Map<string, ts.Node>();
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) {
      found.set(statement.name.text, statement);
    }
    if (ts.isVariableStatement(statement)) {
      for (const declared of statement.declarationList.declarations) {
        if (ts.isIdentifier(declared.name)) found.set(declared.name.text, declared);
      }
    }
  }
  return found;
}

/** Names imported into a module, with the module and the name each comes from. */
function importBindings(source: ts.SourceFile): Map<string, { spec: string; name: string }> {
  const found = new Map<string, { spec: string; name: string }>();
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      continue;
    }
    const spec = statement.moduleSpecifier.text;
    const bindings = statement.importClause?.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) {
        found.set(element.name.text, { spec, name: (element.propertyName ?? element.name).text });
      }
    }
  }
  return found;
}

/** What an exported name of a module is: a local declaration, or another module's export. */
type ExportTarget =
  { kind: 'local'; node: ts.Node } | { kind: 'module'; spec: string; name: string } | undefined;

function exportTarget(source: ts.SourceFile, exported: string): ExportTarget {
  const locals = localDeclarations(source);
  const imports = importBindings(source);
  const ofLocalName = (local: string): ExportTarget => {
    const node = locals.get(local);
    if (node) return { kind: 'local', node };
    const imported = imports.get(local);
    if (imported) return { kind: 'module', spec: imported.spec, name: imported.name };
    return undefined;
  };
  for (const statement of source.statements) {
    if (hasExportModifier(statement) && !hasDefaultModifier(statement)) {
      if (ts.isFunctionDeclaration(statement) && statement.name?.text === exported) {
        return { kind: 'local', node: statement };
      }
      if (ts.isVariableStatement(statement)) {
        for (const declared of statement.declarationList.declarations) {
          if (ts.isIdentifier(declared.name) && declared.name.text === exported) {
            return { kind: 'local', node: declared };
          }
        }
      }
    }
    if (
      ts.isExportDeclaration(statement) &&
      !statement.isTypeOnly &&
      statement.exportClause &&
      ts.isNamedExports(statement.exportClause)
    ) {
      for (const element of statement.exportClause.elements) {
        if (element.name.text !== exported) continue;
        const local = (element.propertyName ?? element.name).text;
        if (statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)) {
          return { kind: 'module', spec: statement.moduleSpecifier.text, name: local };
        }
        return ofLocalName(local);
      }
    }
  }
  return undefined;
}

/** The last name of a callee: `foo(...)` → foo, `jobs.canReadJob(...)` → canReadJob. */
function calleeName(expression: ts.Expression): string | undefined {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text;
  if (ts.isParenthesizedExpression(expression)) return calleeName(expression.expression);
  if (ts.isNonNullExpression(expression)) return calleeName(expression.expression);
  return undefined;
}

/**
 * Every callee name inside `node`, following calls to the module's own top-level functions
 * (transitively). An initializer that names an imported function counts as calling it.
 */
function callsWithin(node: ts.Node, source: ts.SourceFile): Set<string> {
  const locals = localDeclarations(source);
  const names = new Set<string>();
  const visited = new Set<ts.Node>();
  const walk = (current: ts.Node) => {
    if (ts.isCallExpression(current)) {
      const name = calleeName(current.expression);
      if (name) {
        const noScopes =
          CORE_SCOPED_WRAPPERS.includes(name) &&
          !GATES_SCOPED_WITHOUT_A_LIST.includes(name) &&
          current.arguments.some(isEmptyArray);
        names.add(noScopes ? GATE_WITHOUT_SCOPES : name);
        const local = ts.isIdentifier(current.expression) ? locals.get(name) : undefined;
        if (local && !visited.has(local)) {
          visited.add(local);
          walk(local);
        }
      }
    }
    current.forEachChild(walk);
  };
  visited.add(node);
  walk(node);
  return names;
}

/**
 * Resolves a module specifier, imported from the module `from`, to that module's file name and
 * text, or null if it is not followed.
 */
type ModuleResolver = (spec: string, from: string) => { file: string; text: string } | null;

function handlerCalls(
  source: ts.SourceFile,
  name: string,
  resolve: ModuleResolver,
  seen: Set<string>,
): Set<string> | undefined {
  const key = `${source.fileName}#${name}`;
  if (seen.has(key)) return new Set();
  seen.add(key);
  const target = exportTarget(source, name);
  if (!target) return undefined;
  if (target.kind === 'local') {
    const node = target.node;
    // `export const loader = other`: follow `other`, declared here or imported
    if (ts.isVariableDeclaration(node) && node.initializer && ts.isIdentifier(node.initializer)) {
      const other = node.initializer.text;
      const local = localDeclarations(source).get(other);
      if (local) return callsWithin(local, source);
      const imported = importBindings(source).get(other);
      if (imported) {
        return followModule(source, imported.spec, imported.name, resolve, seen) ?? new Set();
      }
    }
    return callsWithin(node, source);
  }
  return followModule(source, target.spec, target.name, resolve, seen) ?? new Set();
}

function followModule(
  from: ts.SourceFile,
  spec: string,
  name: string,
  resolve: ModuleResolver,
  seen: Set<string>,
): Set<string> | undefined {
  const resolved = resolve(spec, from.fileName);
  if (!resolved) return undefined;
  return handlerCalls(parse(resolved.file, resolved.text), name, resolve, seen);
}

/**
 * What a route module exports must be readable from its syntax. A destructured export
 * (`export const { loader } = handlers`) or a star export (`export * from`, `export * as`) could
 * export a handler the scan cannot see, so the scan fails on one.
 */
function assertReadableExports(source: ts.SourceFile) {
  for (const statement of source.statements) {
    if (ts.isVariableStatement(statement) && hasExportModifier(statement)) {
      for (const declared of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declared.name)) {
          throw new Error(
            `${source.fileName}: a route module may not export through a destructuring pattern (export each handler by name)`,
          );
        }
      }
    }
    if (
      ts.isExportDeclaration(statement) &&
      !statement.isTypeOnly &&
      (!statement.exportClause || ts.isNamespaceExport(statement.exportClause))
    ) {
      throw new Error(
        `${source.fileName}: a route module may not use export * (export each handler by name)`,
      );
    }
  }
}

function handlersIn(file: string, text: string, resolve: ModuleResolver): RouteHandler[] {
  const source = parse(file, text);
  assertReadableExports(source);
  const found: RouteHandler[] = [];
  for (const handler of ['loader', 'action'] as const) {
    if (!exportTarget(source, handler)) continue;
    const calls = handlerCalls(source, handler, resolve, new Set()) ?? new Set<string>();
    found.push({ file, handler, calls });
  }
  return found;
}

/**
 * The same reading for one source text (re-exports resolved through `resolve`, which returns the
 * source text of the module a specifier names, or null); used by the export-form tests.
 */
export function readHandlersFromSource(
  file: string,
  text: string,
  resolve?: (spec: string) => string | null,
): RouteHandler[] {
  return handlersIn(file, text, (spec) => {
    const resolved = resolve?.(spec);
    return resolved == null ? null : { file: spec, text: resolved };
  });
}

const EXTENSIONS = ['', '.ts', '.tsx', '.js', '.jsx', '/index.ts', '/index.tsx'];

/** Follows relative specifiers to a file inside `root` (absolute); anything else is not followed. */
function resolverFor(root: string): ModuleResolver {
  return (spec, from) => {
    if (!spec.startsWith('.')) return null;
    const base = path.resolve(path.dirname(from), spec);
    const candidates = EXTENSIONS.map((ext) => base + ext).concat(
      /\.js$/.test(base) ? [base.replace(/\.js$/, '.ts'), base.replace(/\.js$/, '.tsx')] : [],
    );
    const file = candidates.find((c) => existsSync(c) && statSync(c).isFile());
    if (!file || !file.startsWith(root + path.sep)) return null;
    return { file, text: readFileSync(file, 'utf8') };
  };
}

/** The handlers on disk, read once per test process (each guard gets its own copy). */
let routeHandlersCache: RouteHandler[] | undefined;

/**
 * Exported loader/action of each route module, with every callee name inside it, following calls
 * to functions declared in the same file (transitively) and re-exports
 * (`export { loader } from './x'`) within the same root. Callee names: identifiers, and the last
 * name of a property access (`jobs.canReadJob` → `canReadJob`).
 */
export function readRouteHandlers(): RouteHandler[] {
  routeHandlersCache ??= scanRouteHandlers();
  return routeHandlersCache.map((h) => ({ ...h, calls: new Set(h.calls) }));
}

function scanRouteHandlers(): RouteHandler[] {
  const inRoots = handlerRoots().flatMap((root) => {
    const absRoot = path.join(CURVENOTE_DIR, root);
    return sourceFiles(absRoot).flatMap((file) => {
      const text = readFileSync(file, 'utf8');
      // A route module is always read, so the scan sees an `export *` that names no handler
      if (!isRouteModule(relToCurvenote(file)) && !/\b(loader|action)\b/.test(text)) return [];
      return handlersIn(file, text, resolverFor(absRoot)).map((h) => ({
        ...h,
        file: relToCurvenote(file),
      }));
    });
  });
  const files = HANDLER_FILES.filter((rel) => existsSync(path.join(CURVENOTE_DIR, rel))).flatMap(
    (rel) => {
      const abs = path.join(CURVENOTE_DIR, rel);
      return handlersIn(abs, readFileSync(abs, 'utf8'), resolverFor(path.dirname(abs))).map(
        (h) => ({ ...h, file: rel }),
      );
    },
  );
  return [...inRoots, ...files];
}

/** A file React Router routes to: under a `routes/` directory, or one of HANDLER_FILES. */
export function isRouteModule(file: string): boolean {
  return HANDLER_FILES.includes(file) || file.split('/').includes('routes');
}

/** The statements of a function-like node's body (an expression body is one `return`). */
function bodyOf(node: ts.Node): readonly ts.Node[] | undefined {
  let fn: ts.Node | undefined = node;
  if (ts.isVariableDeclaration(node)) fn = node.initializer;
  if (!fn) return undefined;
  if (ts.isFunctionDeclaration(fn) || ts.isFunctionExpression(fn)) return fn.body?.statements;
  if (ts.isArrowFunction(fn)) return ts.isBlock(fn.body) ? fn.body.statements : [fn.body];
  return undefined;
}

/** Whether an init object literal (`{ status: 405, ... }`) sets status 405. */
function is405Init(init: ts.Expression | undefined): boolean {
  return (
    !!init &&
    ts.isObjectLiteralExpression(init) &&
    init.properties.some(
      (p) =>
        ts.isPropertyAssignment(p) &&
        ts.isIdentifier(p.name) &&
        p.name.text === 'status' &&
        ts.isNumericLiteral(p.initializer) &&
        p.initializer.text === '405',
    )
  );
}

/** `params.x`, `params['x']` or `args.params.x`: a route parameter, read from the URL. */
function isParamsRead(expression: ts.Expression): boolean {
  const chain: string[] = [];
  let node: ts.Expression = expression;
  while (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
    if (ts.isElementAccessExpression(node) && !ts.isStringLiteral(node.argumentExpression)) {
      return false;
    }
    chain.unshift(
      ts.isPropertyAccessExpression(node)
        ? node.name.text
        : (node.argumentExpression as ts.StringLiteral).text,
    );
    node = node.expression;
  }
  if (!ts.isIdentifier(node)) return false;
  chain.unshift(node.text);
  return chain[0] === 'params' || (chain.length > 2 && chain[1] === 'params');
}

/**
 * An argument that reads nothing: a literal, a template or `+` of such, a route
 * parameter, or an object or array literal of such.
 */
function isInert(expression: ts.Expression): boolean {
  if (ts.isParenthesizedExpression(expression) || ts.isAsExpression(expression)) {
    return isInert(expression.expression);
  }
  if (
    ts.isStringLiteral(expression) ||
    ts.isNumericLiteral(expression) ||
    ts.isNoSubstitutionTemplateLiteral(expression) ||
    expression.kind === ts.SyntaxKind.NullKeyword ||
    expression.kind === ts.SyntaxKind.TrueKeyword ||
    expression.kind === ts.SyntaxKind.FalseKeyword
  ) {
    return true;
  }
  if (ts.isIdentifier(expression)) return expression.text === 'undefined';
  if (ts.isTemplateExpression(expression)) {
    return expression.templateSpans.every((span) => isInert(span.expression));
  }
  if (
    ts.isBinaryExpression(expression) &&
    expression.operatorToken.kind === ts.SyntaxKind.PlusToken
  ) {
    return isInert(expression.left) && isInert(expression.right);
  }
  if (ts.isArrayLiteralExpression(expression)) return expression.elements.every(isInert);
  if (ts.isObjectLiteralExpression(expression)) {
    return expression.properties.every(
      (p) =>
        ts.isPropertyAssignment(p) && !ts.isComputedPropertyName(p.name) && isInert(p.initializer),
    );
  }
  return isParamsRead(expression);
}

/**
 * A value that reads nothing: `redirect(...)`, `new Response(...)`, `null`, or a 405
 * (`error405()`, `httpError(405, ...)`, `data(..., { status: 405 })`,
 * `Response.json(..., { status: 405 })`), every argument inert (literals, templates and route
 * parameters only).
 */
function isTrivialValue(expression: ts.Expression): boolean {
  if (ts.isAwaitExpression(expression)) return isTrivialValue(expression.expression);
  if (ts.isParenthesizedExpression(expression)) return isTrivialValue(expression.expression);
  if (expression.kind === ts.SyntaxKind.NullKeyword) return true;
  if (ts.isNewExpression(expression)) {
    return (
      ts.isIdentifier(expression.expression) &&
      expression.expression.text === 'Response' &&
      (expression.arguments ?? []).every(isInert)
    );
  }
  if (!ts.isCallExpression(expression)) return false;
  if (!expression.arguments.every(isInert)) return false;
  const callee = expression.expression;
  const [first, second] = expression.arguments;
  if (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    callee.expression.text === 'Response' &&
    callee.name.text === 'json'
  ) {
    return is405Init(second);
  }
  if (!ts.isIdentifier(callee)) return false;
  switch (callee.text) {
    case 'redirect':
    case 'error405':
      return true;
    case 'httpError':
      return !!first && ts.isNumericLiteral(first) && first.text === '405';
    case 'data':
      return is405Init(second);
    default:
      return false;
  }
}

/** `console.log(...)` and the like: a statement that reads nothing. */
function isConsoleCall(statement: ts.Node): boolean {
  return (
    ts.isExpressionStatement(statement) &&
    ts.isCallExpression(statement.expression) &&
    ts.isPropertyAccessExpression(statement.expression.expression) &&
    ts.isIdentifier(statement.expression.expression.expression) &&
    statement.expression.expression.expression.text === 'console'
  );
}

/**
 * A handler whose body, apart from console logging, is one `return` (or `throw`) of a value that
 * reads nothing: a redirect, a bare Response, `null` or a 405.
 */
function isTrivialHandler(handler: RouteHandler, source: ts.SourceFile): boolean {
  const target = exportTarget(source, handler.handler);
  if (target?.kind !== 'local') return false;
  const body = bodyOf(target.node)?.filter((statement) => !isConsoleCall(statement));
  if (!body || body.length !== 1) return false;
  const [only] = body;
  if (ts.isReturnStatement(only) || ts.isThrowStatement(only)) {
    return !!only.expression && isTrivialValue(only.expression);
  }
  return ts.isExpression(only as ts.Expression) && isTrivialValue(only as ts.Expression);
}

const has = (calls: Set<string>, names: readonly string[]) => names.some((n) => calls.has(n));

/**
 * How a handler is gated; the first rule that applies. `inline` marks a `scoped` handler gated
 * only by withContext or a signed-in gate plus an inline check: the names show a check
 * is called, not that it guards what the handler returns, so its entry needs a reviewed reason.
 */
export function gateOf(
  handler: RouteHandler,
  source: ts.SourceFile,
): { tier: RouteTier; inline: boolean } {
  if (isTrivialHandler(handler, source)) return { tier: 'trivial', inline: false };
  const { calls } = handler;
  if (has(calls, MACHINE_VERIFIERS)) return { tier: 'machine', inline: false };
  if (has(calls, SCOPED_WRAPPERS)) return { tier: 'scoped', inline: false };
  if (has(calls, INLINE_WRAPPERS)) return { tier: 'scoped', inline: true };
  const signedIn = [...SIGNED_IN_WRAPPERS, GATE_WITHOUT_SCOPES];
  if (has(calls, [...signedIn, 'withContext']) && has(calls, INLINE_CHECKS)) {
    return { tier: 'scoped', inline: true };
  }
  if (has(calls, signedIn)) return { tier: 'signed-in', inline: false };
  return { tier: 'public', inline: false };
}

/** How a handler is gated (`gateOf`'s tier). */
export function tierOf(handler: RouteHandler, source: ts.SourceFile): RouteTier {
  return gateOf(handler, source).tier;
}

export type InventoryEntry = {
  file: string;
  handler: 'loader' | 'action';
  tier: RouteTier;
  /** Scoped only through an inline check: needs a reason. */
  inline?: boolean;
  reason?: string;
};

/** Every handler on disk with the tier the scan computes, sorted by file then handler. */
export function scanRouteTiers(): InventoryEntry[] {
  const sources = new Map<string, ts.SourceFile>();
  return readRouteHandlers()
    .map((handler) => {
      let source = sources.get(handler.file);
      if (!source) {
        const abs = path.join(CURVENOTE_DIR, handler.file);
        source = parse(abs, readFileSync(abs, 'utf8'));
        sources.set(handler.file, source);
      }
      const { tier, inline } = gateOf(handler, source);
      return { file: handler.file, handler: handler.handler, tier, ...(inline ? { inline } : {}) };
    })
    .sort(compareEntries);
}

export function compareEntries(a: { file: string; handler: string }, b: typeof a) {
  if (a.file !== b.file) return a.file < b.file ? -1 : 1;
  return a.handler < b.handler ? -1 : a.handler > b.handler ? 1 : 0;
}

/** The handler root (relative to `curvenote/`) a file belongs to, whether or not it is on disk. */
export function rootOfFile(file: string): string | undefined {
  if (HANDLER_FILES.includes(file)) return file;
  const parts = file.split('/');
  for (const pattern of HANDLER_ROOT_PATTERNS) {
    const segments = pattern.split('/');
    if (segments.every((segment, i) => segment === '*' || segment === parts[i])) {
      return parts.slice(0, segments.length).join('/');
    }
  }
  return undefined;
}

/** Every callee name inside the top-level function `name` of a module (same rules as handlers). */
export function callsOfFunction(file: string, text: string, name: string): Set<string> | undefined {
  const source = parse(file, text);
  const node = localDeclarations(source).get(name);
  return node ? callsWithin(node, source) : undefined;
}

/** Submodule directories under `curvenote/`, from the repository's root .gitmodules. */
export function curvenoteSubmodules(): string[] {
  const gitmodules = path.join(CURVENOTE_DIR, '..', '.gitmodules');
  if (!existsSync(gitmodules)) return [];
  return [
    ...readFileSync(gitmodules, 'utf8').matchAll(/^\s*path\s*=\s*curvenote\/(\S+)\s*$/gm),
  ].map((m) => m[1]);
}

/** The handler roots under `extensions/` that are in-tree (not in a submodule). */
export function inTreeExtensionRoots(): string[] {
  const submodules = curvenoteSubmodules();
  return handlerRoots().filter(
    (root) =>
      root.startsWith('extensions/') &&
      !submodules.some((sm) => root === sm || root.startsWith(`${sm}/`)),
  );
}

/** Top-level exported functions (declarations and const initializers) of a module, by name. */
function exportedFunctionNames(source: ts.SourceFile): string[] {
  const names: string[] = [];
  for (const statement of source.statements) {
    if (!hasExportModifier(statement)) continue;
    if (ts.isFunctionDeclaration(statement) && statement.name) names.push(statement.name.text);
    if (ts.isVariableStatement(statement)) {
      for (const declared of statement.declarationList.declarations) {
        if (ts.isIdentifier(declared.name)) names.push(declared.name.text);
      }
    }
  }
  return names;
}

/**
 * Gate wrappers extensions define (found by scanning, never named in test source): an
 * exported `with…Context` function in an extension handler root that calls a core scoped gate
 * (`inline: false`), or a signed-in gate and an inline check (`inline: true`: a handler behind it
 * is scoped only through that check). By name, with the file that defines it.
 */
function findExtensionWrappers(): Record<string, { file: string; inline: boolean }> {
  const found: Record<string, { file: string; inline: boolean }> = {};
  for (const root of handlerRoots().filter((r) => r.startsWith('extensions/'))) {
    for (const file of sourceFiles(path.join(CURVENOTE_DIR, root))) {
      const text = readFileSync(file, 'utf8');
      if (!/export\s+(async\s+)?(function|const)\s+with\w*Context\b/.test(text)) continue;
      const source = parse(file, text);
      for (const name of exportedFunctionNames(source)) {
        if (!/^with\w*Context$/.test(name) || CORE_SCOPED_WRAPPERS.includes(name)) continue;
        const calls = callsOfFunction(file, text, name);
        if (!calls) continue;
        const scoped = CORE_SCOPED_WRAPPERS.some((w) => calls.has(w));
        const checked =
          SIGNED_IN_WRAPPERS.some((w) => calls.has(w)) && INLINE_CHECKS.some((c) => calls.has(c));
        if (scoped || checked) found[name] = { file: relToCurvenote(file), inline: !scoped };
      }
    }
  }
  return found;
}

/** Extension gate wrappers on disk (absent submodules have none), by name. */
export const EXTENSION_WRAPPERS: Readonly<Record<string, { file: string; inline: boolean }>> =
  findExtensionWrappers();

/** Every scoped gate: the core ones and the extension wrappers that call one. */
export const SCOPED_WRAPPERS: readonly string[] = [
  ...CORE_SCOPED_WRAPPERS,
  ...Object.entries(EXTENSION_WRAPPERS)
    .filter(([, w]) => !w.inline)
    .map(([name]) => name),
];

/** Extension wrappers that gate only by a signed-in gate and an inline check. */
export const INLINE_WRAPPERS: readonly string[] = Object.entries(EXTENSION_WRAPPERS)
  .filter(([, w]) => w.inline)
  .map(([name]) => name);
