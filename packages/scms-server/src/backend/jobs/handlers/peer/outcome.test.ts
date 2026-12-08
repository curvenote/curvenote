// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';
import { nextSendStep } from './outcome.js';

const origin = 'http://localhost:3031';

function refused(status: number | null, reason: string | null = null) {
  return { ok: false as const, status, reason };
}

describe('nextSendStep', () => {
  test('an accepted submission is sent', () => {
    expect(nextSendStep({ ok: true, bId: 'b-1' }, { attempt: 1, origin })).toEqual({
      kind: 'sent',
    });
  });

  test('attempts 1 to 4 retry after 1 s, 5 s, 30 s and 120 s', () => {
    const delays = [1, 2, 3, 4].map((attempt) => nextSendStep(refused(503), { attempt, origin }));
    expect(delays).toEqual([
      { kind: 'retry', delayMs: 1_000 },
      { kind: 'retry', delayMs: 5_000 },
      { kind: 'retry', delayMs: 30_000 },
      { kind: 'retry', delayMs: 120_000 },
    ]);
  });

  test('after the last retry with no answer, it gives up with "No answer from" the origin', () => {
    expect(nextSendStep(refused(null), { attempt: 5, origin })).toEqual({
      kind: 'give-up',
      note: 'No answer from http://localhost:3031',
    });
  });

  test('after the last retry with an answer, the note names the status and the reason', () => {
    expect(nextSendStep(refused(503), { attempt: 5, origin })).toEqual({
      kind: 'give-up',
      note: 'http://localhost:3031 answered 503',
    });
    expect(nextSendStep(refused(400, 'invalid-body'), { attempt: 5, origin })).toEqual({
      kind: 'give-up',
      note: 'http://localhost:3031 answered 400: invalid-body',
    });
  });

  test('a 409 revision-not-allowed gives up on the first attempt', () => {
    expect(nextSendStep(refused(409, 'revision-not-allowed'), { attempt: 1, origin })).toEqual({
      kind: 'give-up',
      note: 'http://localhost:3031 answered 409: revision-not-allowed',
    });
  });

  test('a 409 for another reason is retried', () => {
    expect(nextSendStep(refused(409, 'in-progress'), { attempt: 1, origin })).toEqual({
      kind: 'retry',
      delayMs: 1_000,
    });
  });
});
