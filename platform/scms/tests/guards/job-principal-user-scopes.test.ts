/* eslint-disable import/no-extraneous-dependencies */
/**
 * A job-token request is never answered as the anonymous principal.
 *
 * A request carrying a verified job token has a job principal (`ctx.$jobPrincipal`) and no user
 * (`ctx.user` undefined). The user-scope helpers (`userHasScope`, `requireScopes`,
 * `userHasGlobalScope`, `scopeHolderFor`, …) take a user, not a context: given `undefined` they
 * cannot tell a job token from a signed-out caller, and under `api.authzEnforce.*: scopes` they
 * decide for "no user" as the anonymous principal (the ANON role's scopes). So a job token must
 * never reach them.
 *
 * Where a job principal can exist is bounded: `withContext` refuses a job token (401) on every
 * route that has not opted in, and the opt-ins are listed and reviewed
 * (app/routes/api/job-token-routes.test.ts). This guard checks the other half, in every handler
 * that opts in (the `optIn` findings of the shared, memoised token usage scan): each call of a
 * user-scope helper with a user read from a context (`ctx.user`, or a local bound to it) comes
 * after a branch that rules the job principal out, so the call runs only when there is none:
 *
 *   if (!ctx.authorized.handshake && !ctx.authorized.job) requireScopes(ctx.user, […]);
 *   if (ctx.authorized.job) return …;  userHasScope(ctx.user, …);
 *   const byWorker = ctx.authorized.handshake || ctx.authorized.job;  if (!byWorker) …
 *
 * A user read through `userForScopeRules(ctx)` (scms-server) needs no branch: it refuses (403) a
 * context that carries a job principal, so it is not a finding.
 *
 * A job principal is ruled out by a test on `authorized.job`, `$jobPrincipal` or
 * `isJobTokenContext(…)`: inside the branch where that test cannot hold, or after a branch where it
 * holds that always returns or throws. Calls in the module's own functions that the handler calls
 * are checked the same way. The helpers that take a context (`canReadJob`, `canUpdateJob`,
 * `assertCanCommitToCdnKey`, `canLinkJobToSubmissionVersion`, `withAPISubmissionContext`) decide a
 * job token by its grants first and never fall through to their user rules
 * (packages/scms-server/tests/authz/jobPrincipalNeverAnonymous.test.ts).
 */
import path from 'node:path';
import ts from 'typescript';
import { beforeAll, describe, expect, test } from 'vitest';
import {
  CURVENOTE_DIR,
  SCAN_TIMEOUT_MS,
  handlerRoots,
  relToCurvenote,
  sourceFiles,
  sourceText,
} from './routeSources';
import { scanTokenUsages } from './tokenUsage';

/** Helpers that decide for a user, and for no user as the anonymous principal. */
export const USER_SCOPE_HELPERS: readonly string[] = [
  'userHasScope',
  'userHasScopes',
  'userHasSiteScope',
  'userHasSiteScopes',
  'userHasWorkScope',
  'userHasGlobalScope',
  'userCanSubmitToSite',
  'userAdminBypass',
  'requireScopes',
  'requireSiteScope',
  'requireWorkScope',
  'scopeHolderFor',
  'getUserScopesSet',
];

type Finding = { handler: string; helper: string; line: number; guarded: boolean };

function unwrap(expression: ts.Expression): ts.Expression {
  let inner = expression;
  while (
    ts.isParenthesizedExpression(inner) ||
    ts.isAsExpression(inner) ||
    ts.isNonNullExpression(inner) ||
    ts.isSatisfiesExpression(inner)
  ) {
    inner = inner.expression;
  }
  return inner;
}

function calleeName(expression: ts.Expression): string | undefined {
  const inner = unwrap(expression);
  if (ts.isIdentifier(inner)) return inner.text;
  if (ts.isPropertyAccessExpression(inner)) return inner.name.text;
  return undefined;
}

/** `x.user` (any object), possibly wrapped. */
function isUserRead(expression: ts.Expression): boolean {
  const inner = unwrap(expression);
  return ts.isPropertyAccessExpression(inner) && inner.name.text === 'user';
}

/** Names in `scope` bound by `const|let x = <expr>` to their initializer. */
function bindings(scope: ts.Node): Map<string, ts.Expression> {
  const found = new Map<string, ts.Expression>();
  const visit = (node: ts.Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      found.set(node.name.text, node.initializer);
    }
    ts.forEachChild(node, visit);
  };
  visit(scope);
  return found;
}

/** A test that holds exactly when the context carries a job principal (or something implied by it). */
function isJobTest(
  expression: ts.Expression,
  bound: Map<string, ts.Expression>,
  depth = 0,
): boolean {
  const inner = unwrap(expression);
  if (ts.isPropertyAccessExpression(inner)) {
    if (inner.name.text === '$jobPrincipal') return true;
    if (
      inner.name.text === 'job' &&
      ts.isPropertyAccessExpression(unwrap(inner.expression)) &&
      (unwrap(inner.expression) as ts.PropertyAccessExpression).name.text === 'authorized'
    ) {
      return true;
    }
  }
  if (ts.isPrefixUnaryExpression(inner) && inner.operator === ts.SyntaxKind.ExclamationToken) {
    // `!!x` is x
    const operand = unwrap(inner.operand);
    if (
      ts.isPrefixUnaryExpression(operand) &&
      operand.operator === ts.SyntaxKind.ExclamationToken
    ) {
      return isJobTest(operand.operand, bound, depth);
    }
  }
  if (ts.isCallExpression(inner) && calleeName(inner.expression) === 'isJobTokenContext') {
    return true;
  }
  if (ts.isIdentifier(inner) && depth < 4) {
    const init = bound.get(inner.text);
    return !!init && isJobTest(init, bound, depth + 1);
  }
  return false;
}

/** Whether `expression` is true whenever there is a job principal ("job ⇒ expression"). */
function impliedByJob(
  expression: ts.Expression,
  bound: Map<string, ts.Expression>,
  depth = 0,
): boolean {
  const inner = unwrap(expression);
  if (isJobTest(inner, bound, depth)) return true;
  if (ts.isBinaryExpression(inner) && inner.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
    return impliedByJob(inner.left, bound, depth) || impliedByJob(inner.right, bound, depth);
  }
  if (
    ts.isBinaryExpression(inner) &&
    inner.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
  ) {
    return impliedByJob(inner.left, bound, depth) && impliedByJob(inner.right, bound, depth);
  }
  if (ts.isIdentifier(inner) && depth < 4) {
    const init = bound.get(inner.text);
    return !!init && impliedByJob(init, bound, depth + 1);
  }
  return false;
}

/** Whether `expression` can be true only when there is no job principal ("expression ⇒ no job"). */
function excludesJob(
  expression: ts.Expression,
  bound: Map<string, ts.Expression>,
  depth = 0,
): boolean {
  const inner = unwrap(expression);
  if (ts.isPrefixUnaryExpression(inner) && inner.operator === ts.SyntaxKind.ExclamationToken) {
    return impliedByJob(inner.operand, bound, depth);
  }
  if (
    ts.isBinaryExpression(inner) &&
    inner.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
  ) {
    return excludesJob(inner.left, bound, depth) || excludesJob(inner.right, bound, depth);
  }
  if (ts.isBinaryExpression(inner) && inner.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
    return excludesJob(inner.left, bound, depth) && excludesJob(inner.right, bound, depth);
  }
  if (ts.isIdentifier(inner) && depth < 4) {
    const init = bound.get(inner.text);
    return !!init && excludesJob(init, bound, depth + 1);
  }
  return false;
}

/** A statement that never completes normally: a return or throw, or a block ending in one. */
function alwaysExits(statement: ts.Statement): boolean {
  if (ts.isReturnStatement(statement) || ts.isThrowStatement(statement)) return true;
  if (ts.isBlock(statement)) {
    const last = statement.statements[statement.statements.length - 1];
    return !!last && alwaysExits(last);
  }
  if (ts.isIfStatement(statement)) {
    return (
      alwaysExits(statement.thenStatement) &&
      !!statement.elseStatement &&
      alwaysExits(statement.elseStatement)
    );
  }
  return false;
}

/** Whether the call at `node` (inside `body`) runs only when the job principal is ruled out. */
function isGuarded(node: ts.Node, body: ts.Node, bound: Map<string, ts.Expression>): boolean {
  for (let child = node, at = node.parent; at && child !== body; child = at, at = at.parent) {
    if (ts.isIfStatement(at)) {
      if (child === at.thenStatement && excludesJob(at.expression, bound)) return true;
      if (child === at.elseStatement && impliedByJob(at.expression, bound)) return true;
    }
    if (ts.isConditionalExpression(at)) {
      if (child === at.whenTrue && excludesJob(at.condition, bound)) return true;
      if (child === at.whenFalse && impliedByJob(at.condition, bound)) return true;
    }
    if (ts.isBinaryExpression(at) && child === at.right) {
      const op = at.operatorToken.kind;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken && excludesJob(at.left, bound)) return true;
      if (op === ts.SyntaxKind.BarBarToken && impliedByJob(at.left, bound)) return true;
    }
    if (ts.isBlock(at) || ts.isSourceFile(at)) {
      const statements = at.statements as ts.NodeArray<ts.Statement>;
      const index = statements.indexOf(child as ts.Statement);
      for (const earlier of statements.slice(0, Math.max(index, 0))) {
        if (
          ts.isIfStatement(earlier) &&
          impliedByJob(earlier.expression, bound) &&
          alwaysExits(earlier.thenStatement)
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

/** Top-level functions of a module, by name (what a handler may call). */
function localFunctions(source: ts.SourceFile): Map<string, ts.Node> {
  const found = new Map<string, ts.Node>();
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) {
      found.set(statement.name.text, statement);
    }
    if (ts.isVariableStatement(statement)) {
      for (const declared of statement.declarationList.declarations) {
        if (ts.isIdentifier(declared.name) && declared.initializer) {
          found.set(declared.name.text, declared.initializer);
        }
      }
    }
  }
  return found;
}

/**
 * Every user-scope helper call with a user read from a context in the named handlers of a module
 * (and the module's own functions they call), each with whether a job branch rules it out.
 * `handlers` of `['*']` means every exported function.
 */
export function userScopeCalls(
  fileName: string,
  text: string,
  handlers: readonly string[],
): Finding[] {
  const source = ts.createSourceFile(
    fileName,
    text,
    ts.ScriptTarget.Latest,
    true,
    /\.tsx$/.test(fileName) ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const locals = localFunctions(source);
  const exported = new Set<string>();
  for (const statement of source.statements) {
    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
    if (!modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    if (ts.isFunctionDeclaration(statement) && statement.name) exported.add(statement.name.text);
    if (ts.isVariableStatement(statement)) {
      for (const d of statement.declarationList.declarations) {
        if (ts.isIdentifier(d.name)) exported.add(d.name.text);
      }
    }
  }
  const wanted = handlers.includes('*') ? [...exported] : handlers.filter((h) => exported.has(h));
  const findings: Finding[] = [];
  for (const handler of wanted) {
    const root = locals.get(handler);
    if (!root) continue;
    const visited = new Set<ts.Node>([root]);
    const queue: ts.Node[] = [root];
    while (queue.length > 0) {
      const body = queue.shift()!;
      const bound = bindings(body);
      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node)) {
          const name = calleeName(node.expression);
          if (name && USER_SCOPE_HELPERS.includes(name)) {
            const fromContext = node.arguments.some((arg) => {
              if (isUserRead(arg)) return true;
              const inner = unwrap(arg);
              if (!ts.isIdentifier(inner)) return false;
              const init = bound.get(inner.text);
              return !!init && isUserRead(init);
            });
            if (fromContext) {
              findings.push({
                handler,
                helper: name,
                line: source.getLineAndCharacterOfPosition(node.getStart()).line + 1,
                guarded: isGuarded(node, body, bound),
              });
            }
          }
          const local = ts.isIdentifier(node.expression)
            ? locals.get(node.expression.text)
            : undefined;
          if (local && !visited.has(local)) {
            visited.add(local);
            queue.push(local);
          }
        }
        ts.forEachChild(node, visit);
      };
      ts.forEachChild(body, visit);
    }
  }
  return findings;
}

/** `file#handler` → the handlers of each route file that opt in to job tokens. */
function optedInHandlers(files: readonly string[]): Map<string, string[]> {
  const byFile = new Map<string, string[]>();
  for (const [file, usages] of scanTokenUsages(files)) {
    const handlers = usages.filter((u) => u.kind === 'optIn').map((u) => u.handler);
    if (handlers.length === 0) continue;
    // An opt-in outside any handler (a shared options object) opts in every handler of the module
    byFile.set(file, handlers.includes('<module>') ? ['*'] : [...new Set(handlers)]);
  }
  return byFile;
}

describe('a job-token request never reaches a user-scope helper', () => {
  test('the scan reads every branch shape that rules a job principal out', () => {
    const calls = (text: string) =>
      userScopeCalls('fixture.tsx', text, ['action']).map(({ helper, guarded }) => [
        helper,
        guarded,
      ]);
    // Not ruled out: a plain call, a call under the job branch, a call where job is only one of an `&&`
    expect(
      calls(`export async function action(args) {
        const ctx = await withAPIWorkerContext(args, { allowJobToken: true });
        requireScopes(ctx.user, ['a']);
        if (ctx.authorized.job) userHasScope(ctx.user, 'b');
        if (!ctx.authorized.handshake || !ctx.authorized.job) userHasSiteScope(ctx.user, 'c', 's');
        if (!ctx.authorized.handshake) userHasWorkScope(ctx.user, 'd', 'w');
      }`),
    ).toEqual([
      ['requireScopes', false],
      ['userHasScope', false],
      ['userHasSiteScope', false],
      ['userHasWorkScope', false],
    ]);
    // Ruled out: the negated branch, an `&&` chain, an else, an early exit, an alias, a ternary,
    // a short circuit, isJobTokenContext, $jobPrincipal, and the module's own helper
    expect(
      calls(`function userRules(ctx) {
        if (isJobTokenContext(ctx)) throw error403();
        return userHasScope(ctx.user, 'h');
      }
      export async function action(args) {
        const ctx = await withAPIWorkerContext(args, { allowJobToken: true });
        if (!ctx.authorized.handshake && !ctx.authorized.job) requireScopes(ctx.user, ['a']);
        if (ctx.authorized.job) { requireJobGrant(ctx, 'x', r); } else { userHasScope(ctx.user, 'b'); }
        const byWorker = ctx.authorized.handshake || ctx.authorized.job;
        const allowed = byWorker ? true : userHasSiteScope(ctx.user, 'c', 's');
        !ctx.$jobPrincipal && userHasWorkScope(ctx.user, 'd', 'w');
        if (byWorker) return data({});
        const user = ctx.user;
        scopeHolderFor(user);
        return userRules(ctx);
      }`),
    ).toEqual([
      ['requireScopes', true],
      ['userHasScope', true],
      ['userHasSiteScope', true],
      ['userHasWorkScope', true],
      ['scopeHolderFor', true],
      ['userHasScope', true],
    ]);
  });

  test('a user read through userForScopeRules, which refuses a job principal, is not a finding', () => {
    expect(
      userScopeCalls(
        'fixture.tsx',
        `export async function action(args) {
          const ctx = await withAPIWorkerContext(args, { allowJobToken: true });
          requireScopes(userForScopeRules(ctx), ['a']);
        }`,
        ['action'],
      ),
    ).toEqual([]);
  });

  test('an early exit counts only when the branch always returns or throws', () => {
    const [finding] = userScopeCalls(
      'fixture.tsx',
      `export async function action(args) {
        const ctx = await withContext(args, { allowJobToken: true });
        if (ctx.authorized.job) { log('job'); }
        requireScopes(ctx.user, ['a']);
      }`,
      ['action'],
    );
    expect(finding).toMatchObject({ helper: 'requireScopes', guarded: false });
  });

  let optedIn: Map<string, string[]>;
  beforeAll(() => {
    optedIn = optedInHandlers(
      handlerRoots().flatMap((root) => sourceFiles(path.join(CURVENOTE_DIR, root))),
    );
  }, SCAN_TIMEOUT_MS);

  test('the scan finds the handlers that opt in to job tokens', () => {
    const files = [...optedIn.keys()].map(relToCurvenote);
    expect(files).toContain('platform/scms/app/routes/api/v1.uploads.stage.tsx');
    expect(files).toContain('platform/scms/app/routes/api/v1.jobs.$jobId.tsx');
    expect(files.length).toBeGreaterThanOrEqual(7);
  });

  test('the stage route, which opts in, checks its user scope only behind its job branch', () => {
    const file = [...optedIn.keys()].find((f) => f.endsWith('api/v1.uploads.stage.tsx'))!;
    const found = userScopeCalls(file, sourceText(file), optedIn.get(file)!);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((f) => f.guarded)).toBe(true);
  });

  test('every user-scope call in a handler that opts in to job tokens is behind a branch that rules the job principal out', () => {
    const unguarded = [...optedIn].flatMap(([file, handlers]) =>
      userScopeCalls(file, sourceText(file), handlers)
        .filter((f) => !f.guarded)
        .map((f) => `${relToCurvenote(file)}#${f.handler}:${f.line} ${f.helper}(…user…)`),
    );
    expect(
      unguarded,
      'branch on ctx.authorized.job (or isJobTokenContext) before calling a user-scope helper: with a job token ctx.user is undefined, which scopes mode decides as the anonymous principal',
    ).toEqual([]);
  });
});
