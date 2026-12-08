// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Prisma } from '@curvenote/scms-db';

const rows = vi.hoisted(() => new Map<string, Prisma.JsonValue>());

vi.mock('../occ.server.js', () => ({
  safeSubmissionVersionJsonUpdate: vi.fn(
    async (id: string, modify: (metadata?: Prisma.JsonValue) => Prisma.JsonObject | null) => {
      const next = modify(rows.get(id));
      if (next) {
        rows.set(id, next);
      }
      return { id, metadata: rows.get(id) };
    },
  ),
}));

import { saveStatusText, takeStatusText } from './statusText.server.js';

const request = { transition: 'request_changes', fields: { notes: 'Add the ethics statement' } };

beforeEach(() => {
  rows.clear();
});

describe('status text', () => {
  test('is taken once, then the slot is empty', async () => {
    rows.set('sv-1', { version: 1 });
    await saveStatusText('sv-1', request);
    const first = await takeStatusText('sv-1');
    const second = await takeStatusText('sv-1');
    expect(first).toEqual(request);
    expect(second).toBeNull();
  });

  test('keeps the rest of the metadata when saved and when taken', async () => {
    rows.set('sv-1', { version: 1, received: { body: 'kept' } });
    await saveStatusText('sv-1', request);
    await takeStatusText('sv-1');
    expect(rows.get('sv-1')).toEqual({ version: 1, received: { body: 'kept' } });
  });

  test('a second save replaces the first', async () => {
    await saveStatusText('sv-1', request);
    const reject = { transition: 'reject', fields: { reason: 'Out of scope' } };
    await saveStatusText('sv-1', reject);
    const taken = await takeStatusText('sv-1');
    expect(taken).toEqual(reject);
  });

  test('takes nothing from a slot that is not status text', async () => {
    rows.set('sv-1', { version: 1, statusText: { transition: 'reject', fields: { reason: 3 } } });
    const taken = await takeStatusText('sv-1');
    expect(taken).toBeNull();
  });
});
