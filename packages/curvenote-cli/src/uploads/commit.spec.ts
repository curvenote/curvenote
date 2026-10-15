import { describe, expect, test, vi } from 'vitest';
import type { ISession } from '../session/types.js';
import { commitUploads } from './commit.js';

function sessionResponding(body: Record<string, unknown>) {
  return {
    config: { apiUrl: 'https://api.example.com/v1' },
    getHeaders: async () => ({}),
    fetch: vi.fn(async () => ({ ok: true, status: 200, json: async () => body })),
    log: { debug: vi.fn(), info: vi.fn(), error: vi.fn() },
  } as unknown as ISession;
}

const data = { cdn: 'https://prv.example.com', cdnKey: 'key', files: [] };

describe('commitUploads', () => {
  test('resolves when every file deployed', async () => {
    const session = sessionResponding({
      message: '2 files deployed to https://prv.example.com/key',
    });
    await expect(commitUploads(session, data)).resolves.toBeUndefined();
  });

  test('throws when the server lists files that failed to deploy', async () => {
    const session = sessionResponding({
      message: '2 files deployed to https://prv.example.com/key; 1 files failed to deploy.',
      failed: [{ path: 'public/a.js' }],
    });
    await expect(commitUploads(session, data)).rejects.toThrow(/1 files? failed/);
    expect(session.log.error).toHaveBeenCalledWith(expect.stringContaining('public/a.js'));
  });

  test('throws when only the message reports failures (older servers)', async () => {
    const session = sessionResponding({
      message: '2 files deployed to https://prv.example.com/key; 1 files failed to deploy.',
    });
    await expect(commitUploads(session, data)).rejects.toThrow(/1 files? failed/);
  });
});
