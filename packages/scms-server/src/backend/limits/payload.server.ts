/**
 * Payload limits on the jobs API. `readLimitedJsonBody` replaces
 * `ensureJsonBodyFromMethod` on the jobs routes: in `off` (the default) it answers exactly as
 * that does; in `log` and `enforce` it reads at most the group's `maxBytes` (Content-Length first,
 * then a count while streaming, so a missing or lying Content-Length cannot get past it) and
 * measures how deeply the JSON nests. `log` reports what `enforce` would refuse and reads on.
 *
 * Refusals use the documented error shape (`httpError`: `{ status, message }`): 413 `payload too
 * large`, 400 `payload too deeply nested`, 400 `message too long`. Nothing here logs a body.
 */
import { error405, httpError } from '@curvenote/scms-core/server';
import { payloadLimits, type PayloadLimitGroup } from './config.js';
import { limitRoute, reportLimit, type LimitPrincipalKind } from './report.server.js';

/** As `isJsonContentType` in utils.server.ts: the media type, not a substring. */
function isJsonContentType(contentType: string | null): boolean {
  if (!contentType) return false;
  return contentType.split(';')[0].trim().toLowerCase() === 'application/json';
}

const tooLarge = () => httpError(413, 'payload too large');

/**
 * How deeply objects and arrays nest (a scalar is 0, `{}` is 1). Iterative (no recursion), and it
 * stops counting at `stopAt + 1`.
 */
export function jsonDepth(value: unknown, stopAt: number): number {
  let deepest = 0;
  const stack: [unknown, number][] = [[value, 1]];
  while (stack.length > 0) {
    const [node, depth] = stack.pop()!;
    if (node === null || typeof node !== 'object') continue;
    if (depth > deepest) deepest = depth;
    if (deepest > stopAt) return stopAt + 1;
    const children = Array.isArray(node) ? node : Object.values(node);
    for (const child of children) {
      if (child !== null && typeof child === 'object') stack.push([child, depth + 1]);
    }
  }
  return deepest;
}

/** The body's bytes, counted as they arrive. With `cap`, stops (cancelling the reader) past it. */
export async function readBytes(
  request: Request,
  cap: number | undefined,
): Promise<{ bytes: Uint8Array; length: number } | 'too_large'> {
  if (!request.body) return { bytes: new Uint8Array(0), length: 0 };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (cap !== undefined && length > cap) {
      await reader.cancel().catch(() => undefined);
      return 'too_large';
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { bytes, length };
}

export async function readLimitedJsonBody(
  request: Request,
  opts: {
    methods: string[];
    group: PayloadLimitGroup;
    config: AppConfig;
    principal: LimitPrincipalKind;
    /** Read as `enforce` whatever the configured mode (as `readTokenRouteBody`'s `enforce`). */
    enforce?: boolean;
  },
): Promise<unknown> {
  if (!opts.methods.includes(request.method)) throw error405();
  if (!isJsonContentType(request.headers.get('content-type'))) {
    throw httpError(400, 'invalid/missing content-type header');
  }
  const limits = payloadLimits(opts.config);
  const mode = opts.enforce ? 'enforce' : limits.mode;
  if (mode === 'off') {
    try {
      return await request.json();
    } catch {
      throw httpError(400, 'invalid request body');
    }
  }

  const max = limits.maxBytes[opts.group];
  const report = (limit: 'payload_bytes' | 'payload_depth', observed: number, of: number) =>
    reportLimit({
      limit,
      mode,
      route: limitRoute(request),
      group: opts.group,
      principal: opts.principal,
      observed,
      max: of,
    });

  const declaredHeader = request.headers.get('content-length');
  const declared =
    declaredHeader !== null && /^\d+$/.test(declaredHeader.trim())
      ? Number(declaredHeader.trim())
      : undefined;
  if (declared !== undefined && declared > max && mode === 'enforce') throw tooLarge();

  const read = await readBytes(request, mode === 'enforce' ? max : undefined);
  if (read === 'too_large') throw tooLarge();
  if (mode === 'log' && (read.length > max || (declared ?? 0) > max)) {
    report('payload_bytes', Math.max(read.length, declared ?? 0), max);
  }

  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(read.bytes));
  } catch {
    throw httpError(400, 'invalid request body');
  }

  const depth = jsonDepth(body, limits.maxDepth);
  if (depth > limits.maxDepth) {
    if (mode === 'enforce') throw httpError(400, 'payload too deeply nested');
    report('payload_depth', depth, limits.maxDepth);
  }
  return body;
}

/** enforce: 400 `message too long` when longer than maxMessageChars; log: report; off: nothing. */
export function checkMessageLength(
  message: string | undefined,
  opts: { config: AppConfig; route: Request; principal: LimitPrincipalKind },
): void {
  if (typeof message !== 'string') return;
  const limits = payloadLimits(opts.config);
  if (limits.mode === 'off' || message.length <= limits.maxMessageChars) return;
  if (limits.mode === 'enforce') throw httpError(400, 'message too long');
  reportLimit({
    limit: 'message_chars',
    mode: 'log',
    route: limitRoute(opts.route),
    group: 'updateJob',
    principal: opts.principal,
    observed: message.length,
    max: limits.maxMessageChars,
  });
}

/**
 * The optional body of a job token route (renewal and exchange): undefined for an empty or blank
 * body, of any content type or none (as the renewal route has always read it), else a JSON
 * object (400 `invalid request body` for bad JSON, 400 `the body must be a JSON object` for any
 * other value). Capped at `maxBytes.tokenRoutes`:
 *
 * - off (the default): the whole body, as before.
 * - log: reports a body over the cap, or nested deeper than `maxDepth`, and reads on.
 * - enforce, or `opts.enforce` whatever the mode (a route new enough to have no earlier answer to
 *   keep): Content-Length over the cap → 413 before reading; past the cap while streaming → 413,
 *   reader cancelled; deeper than `maxDepth` → 400.
 */
export async function readTokenRouteBody(
  request: Request,
  opts: { config: AppConfig; principal: LimitPrincipalKind; enforce?: boolean },
): Promise<Record<string, unknown> | undefined> {
  const limits = payloadLimits(opts.config);
  const mode = opts.enforce ? 'enforce' : limits.mode;
  const max = limits.maxBytes.tokenRoutes;
  const report = (limit: 'payload_bytes' | 'payload_depth', observed: number, of: number) =>
    reportLimit({
      limit,
      mode: 'log',
      route: limitRoute(request),
      group: 'tokenRoutes',
      principal: opts.principal,
      observed,
      max: of,
    });

  let text: string;
  if (mode === 'off') {
    text = await request.text();
  } else {
    const declaredHeader = request.headers.get('content-length');
    const declared =
      declaredHeader !== null && /^\d+$/.test(declaredHeader.trim())
        ? Number(declaredHeader.trim())
        : undefined;
    if (declared !== undefined && declared > max && mode === 'enforce') throw tooLarge();
    const read = await readBytes(request, mode === 'enforce' ? max : undefined);
    if (read === 'too_large') throw tooLarge();
    if (mode === 'log' && (read.length > max || (declared ?? 0) > max)) {
      report('payload_bytes', Math.max(read.length, declared ?? 0), max);
    }
    text = new TextDecoder().decode(read.bytes);
  }

  if (text.trim().length === 0) return undefined;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw httpError(400, 'invalid request body');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw httpError(400, 'the body must be a JSON object');
  }
  if (mode !== 'off') {
    const depth = jsonDepth(body, limits.maxDepth);
    if (depth > limits.maxDepth) {
      if (mode === 'enforce') throw httpError(400, 'payload too deeply nested');
      report('payload_depth', depth, limits.maxDepth);
    }
  }
  return body as Record<string, unknown>;
}
