// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { XMLParser, XMLValidator } from 'fast-xml-parser';

/**
 * Regression tests for the fast-xml-parser DoS advisories fixed in 5.12.x:
 *
 * - GHSA-474x-hrwr-fgx4 (fixed 5.12.0): with the stopNodes option, a stop-node
 *   body of many unterminated `<a ` fragments made readStopNodeData() rescan the
 *   rest of the input from every `<`, costing O(n^2) CPU before the parser threw.
 * - GHSA-7cfw-w2rf-f3jc (fixed 5.12.1): scanAttributeTokens() in the validator
 *   rescanned a leading-whitespace run on every iteration at a stray `=`, costing
 *   quadratic time on the default parse and validate paths.
 *
 * Both inputs are sized so the vulnerable versions take orders of magnitude
 * longer than the budgets asserted here, while fixed versions finish in
 * milliseconds. The assertions hold whether the input throws or parses, so the
 * tests track the time cost rather than any particular error.
 */

const time = (fn: () => void): number => {
  const start = performance.now();
  try {
    fn();
  } catch {
    // a fast throw is as good as a fast parse: either way the scan is bounded
  }
  return performance.now() - start;
};

describe('fast-xml-parser exploit regression tests', () => {
  test('unterminated stop-node fragments do not cost quadratic time (GHSA-474x-hrwr-fgx4)', () => {
    // 40k `<a ` fragments inside a stop node, with no closing `>` anywhere after:
    // on vulnerable versions each fragment rescans the remaining ~120KB of input.
    const fragments = '<a '.repeat(40000);
    const xml = `<root><pre>${fragments}`;
    const parser = new XMLParser({ stopNodes: ['*.pre'] });
    const elapsed = time(() => parser.parse(xml));
    expect(elapsed).toBeLessThan(1500);
  });

  test('unterminated stop-node scaling is near-linear (GHSA-474x-hrwr-fgx4)', () => {
    const parser = new XMLParser({ stopNodes: ['*.pre'] });
    // inputs sized so quadratic scaling costs ~500 ms vs ~2000 ms on vulnerable
    // versions, while fixed versions take ~1 ms vs ~2 ms
    const small = time(() => parser.parse(`<root><pre>${'<a '.repeat(10000)}`));
    const large = time(() => parser.parse(`<root><pre>${'<a '.repeat(20000)}`));
    // doubling the input may at most roughly double the time; quadratic scaling
    // would multiply it by ~4. The floor keeps a trivially-fast small run from
    // making the ratio meaningless while staying far below the quadratic cost.
    expect(large).toBeLessThan(Math.max(small, 20) * 3);
  });

  test('stray equals after a whitespace run does not stall validation (GHSA-7cfw-w2rf-f3jc)', () => {
    // a whitespace run of 200k spaces then a stray `=` in the attribute section:
    // on vulnerable versions each outer iteration re-walks the remaining run.
    const xml = `<root${' '.repeat(200000)}=`;
    const elapsed = time(() => {
      XMLValidator.validate(xml);
    });
    expect(elapsed).toBeLessThan(2000);
  });

  test('stray equals after a whitespace run does not stall parsing (GHSA-7cfw-w2rf-f3jc)', () => {
    const xml = `<root${' '.repeat(200000)}=`;
    const parser = new XMLParser();
    const elapsed = time(() => parser.parse(xml, true));
    expect(elapsed).toBeLessThan(2000);
  });
});
