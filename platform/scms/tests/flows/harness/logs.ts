/**
 * Every log line a flow produces, from both sides: the test process (the queue consumer, the
 * worker and its client, the stand-in services: `console.*`, captured here and still printed) and
 * the test server (its output, appended to the server log by tests/flows/harness/server.mjs).
 * `expectNoTokenInLogs` checks that no token a flow handled appears in any of them.
 */
// eslint-disable-next-line import/no-extraneous-dependencies
import { expect } from 'vitest';
import fs from 'node:fs';
import { format } from 'node:util';
import { serverLogPath } from './server.mjs';

const lines: string[] = [];
let installed = false;

/** Captures the test process's console output from now on (idempotent). */
export function captureLogs(): void {
  if (installed) return;
  installed = true;
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    const original = console[method].bind(console);
    console[method] = (...args: unknown[]) => {
      lines.push(format(...args));
      original(...args);
    };
  }
}

export type LogMark = { inProcess: number; server: number };

/** Where the logs stand now; `logLinesSince` reads what came after. */
export function logMark(): LogMark {
  let server = 0;
  try {
    server = fs.statSync(serverLogPath()).size;
  } catch {
    // no server log yet
  }
  return { inProcess: lines.length, server };
}

/** Every captured line since `mark` (default: all of them), from both sides. */
export function logLinesSince(mark: LogMark = { inProcess: 0, server: 0 }): string[] {
  let serverText = '';
  try {
    const buffer = fs.readFileSync(serverLogPath());
    serverText = buffer.subarray(mark.server).toString('utf8');
  } catch {
    // no server log
  }
  return [...lines.slice(mark.inProcess), ...serverText.split('\n')];
}

/**
 * The part of a token that would give it away in a log: a JWT's signature (a log that prints the
 * whole token prints it too), or the whole value for anything else.
 */
function tellTale(token: string): string {
  const parts = token.split('.');
  return parts.length === 3 && parts[2].length >= 16 ? parts[2] : token;
}

/** No line since `mark` holds any of `tokens` (or a JWT's signature). Short values are skipped. */
export function expectNoTokenInLogs(
  tokens: Iterable<string | undefined | null>,
  mark?: LogMark,
): void {
  const all = logLinesSince(mark);
  const checked = [...new Set([...tokens].filter((t): t is string => !!t && t.length >= 16))];
  for (const token of checked) {
    const needle = tellTale(token);
    const hit = all.find((line) => line.includes(needle));
    const shown = hit?.split(needle).join('<the token>').slice(0, 300);
    expect(hit === undefined, `a log line holds a token: ${shown}`).toBe(true);
  }
}
