/* eslint-disable import/no-extraneous-dependencies */
/**
 * The job token and handshake guards follow imports and usages, not literal
 * names. Reads the TypeScript syntax tree of one file and reports:
 *
 * - `optIn`: a job token opt-in — an `allowJobToken` property that is not a literal `false`
 *   (anywhere: a shared options object in `app/lib` counts), or a call to a job token verifier that
 *   runs outside `withContext` (`verifyJobTokenFromRequest`, `renewJobTokenForRequest`), under any
 *   local name.
 * - `opaqueOptions`: a call to `withContext` or `withAPIWorkerContext` (under any local name: the
 *   wrappers whose options reach `withContext` as they are) whose options are not an object
 *   literal of plain keys: a variable, a spread or a computed key could carry the opt-in unseen.
 * - `rawVerifier`: any import or use of the raw job token verifiers (`verifyJobToken`,
 *   `renewJobToken`, `checkJobTokenClaims`).
 * - `minter`: any import or use of `createHandshakeToken` (aliased or not).
 * - `computedMember`: a computed member (`ns[x]`) of a namespace import, which can reach any
 *   export by a name built at run time.
 * - `handshakeSecret`: any mention of `handshakeSigningSecret` (what signs a handshake with
 *   `jwt.sign` directly).
 *
 * Each finding names the exported handler it is in (`<module>` outside one).
 */
import ts from 'typescript';
import { sourceText } from './routeSources';

export type TokenUsageKind =
  'optIn' | 'opaqueOptions' | 'rawVerifier' | 'minter' | 'computedMember' | 'handshakeSecret';

export type TokenUsage = { kind: TokenUsageKind; handler: string; name: string };

const OPT_IN_VERIFIERS = new Set(['verifyJobTokenFromRequest', 'renewJobTokenForRequest']);
const RAW_VERIFIERS = new Set(['verifyJobToken', 'renewJobToken', 'checkJobTokenClaims']);
const MINTERS = new Set(['createHandshakeToken']);
/** The wrappers whose options reach `withContext` as they are, so may carry the opt-in. */
const OPTIONS_WRAPPERS = new Set(['withContext', 'withAPIWorkerContext']);

function propertyName(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  return undefined;
}

/** The exported function or const a node is inside, by name. */
function enclosingHandler(node: ts.Node): string {
  for (let at: ts.Node | undefined = node; at; at = at.parent) {
    if (ts.isFunctionDeclaration(at) && at.name && isExported(at)) return at.name.text;
    if (ts.isVariableDeclaration(at) && ts.isIdentifier(at.name)) {
      const statement = at.parent?.parent;
      if (statement && ts.isVariableStatement(statement) && isExported(statement)) {
        return at.name.text;
      }
    }
  }
  return '<module>';
}

function isExported(node: ts.Node): boolean {
  return (
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
  );
}

/** Every finding in one source file. */
export function tokenUsages(fileName: string, text: string): TokenUsage[] {
  const source = ts.createSourceFile(
    fileName,
    text,
    ts.ScriptTarget.Latest,
    true,
    /\.tsx$/.test(fileName) ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  /** Local name → the name it was imported as. */
  const imported = new Map<string, string>();
  const namespaces = new Set<string>();
  const found: TokenUsage[] = [];
  const add = (kind: TokenUsageKind, node: ts.Node, name: string) =>
    found.push({ kind, handler: enclosingHandler(node), name });
  const watched = (name: string): TokenUsageKind | undefined => {
    if (RAW_VERIFIERS.has(name)) return 'rawVerifier';
    if (MINTERS.has(name)) return 'minter';
    return undefined;
  };

  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !statement.importClause) continue;
    const bindings = statement.importClause.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) namespaces.add(bindings.name.text);
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) {
        const name = (element.propertyName ?? element.name).text;
        imported.set(element.name.text, name);
        const kind = watched(name);
        if (kind) add(kind, element, name);
      }
    }
  }
  const realName = (local: string) => imported.get(local) ?? local;

  const visit = (node: ts.Node) => {
    if (ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) {
      if (propertyName(node.name) === 'allowJobToken') {
        const isFalse =
          ts.isPropertyAssignment(node) && node.initializer.kind === ts.SyntaxKind.FalseKeyword;
        if (!isFalse) add('optIn', node, 'allowJobToken');
      }
    }
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression)) {
      if (namespaces.has(node.expression.text)) {
        const kind = watched(node.name.text);
        if (kind) add(kind, node, node.name.text);
        if (OPT_IN_VERIFIERS.has(node.name.text)) add('optIn', node, node.name.text);
      }
    }
    if (ts.isElementAccessExpression(node) && ts.isIdentifier(node.expression)) {
      if (namespaces.has(node.expression.text)) add('computedMember', node, node.expression.text);
    }
    if (ts.isIdentifier(node) && node.text === 'handshakeSigningSecret') {
      add('handshakeSecret', node, node.text);
    }
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const name = ts.isIdentifier(callee)
        ? realName(callee.text)
        : ts.isPropertyAccessExpression(callee)
          ? callee.name.text
          : undefined;
      if (name && ts.isIdentifier(callee) && OPT_IN_VERIFIERS.has(name)) add('optIn', node, name);
      if (name && ts.isIdentifier(callee) && imported.has(callee.text) && watched(name)) {
        // already reported at the import
      } else if (name && ts.isIdentifier(callee) && watched(name)) {
        add(watched(name)!, node, name);
      }
      if (name && OPTIONS_WRAPPERS.has(name)) {
        const options = node.arguments[1];
        if (options) {
          const plain =
            ts.isObjectLiteralExpression(options) &&
            options.properties.every(
              (p) =>
                (ts.isPropertyAssignment(p) && propertyName(p.name) !== undefined) ||
                ts.isShorthandPropertyAssignment(p),
            );
          const asIs =
            (ts.isAsExpression(options) || ts.isSatisfiesExpression(options)) &&
            ts.isObjectLiteralExpression(options.expression)
              ? options.expression
              : undefined;
          const plainCast =
            !!asIs &&
            asIs.properties.every(
              (p) =>
                (ts.isPropertyAssignment(p) && propertyName(p.name) !== undefined) ||
                ts.isShorthandPropertyAssignment(p),
            );
          if (!plain && !plainCast) add('opaqueOptions', node, name);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/**
 * Text a file must hold for `tokenUsages` to find anything in it: every finding names one of these
 * identifiers (an aliased import still names the original), or needs a namespace import. A file
 * without any is not parsed.
 */
const MAY_USE =
  /allowJobToken|verifyJobToken|renewJobToken|checkJobTokenClaims|createHandshakeToken|handshakeSigningSecret|withContext|withAPIWorkerContext|\*\s*as\s/;

const usagesCache = new Map<string, readonly TokenUsage[]>();

/**
 * `tokenUsages` of the file at `file` (absolute), read and parsed once per test process: the
 * guards in one test file share the scan. A file whose text cannot hold a finding is not parsed.
 */
export function tokenUsagesOfFile(file: string): TokenUsage[] {
  let found = usagesCache.get(file);
  if (!found) {
    const text = sourceText(file);
    found = MAY_USE.test(text) ? tokenUsages(file, text) : [];
    usagesCache.set(file, found);
  }
  return [...found];
}

/** Each file's findings (an empty list for none), scanned once per process. */
export function scanTokenUsages(files: readonly string[]): Map<string, TokenUsage[]> {
  return new Map(files.map((file) => [file, tokenUsagesOfFile(file)]));
}
