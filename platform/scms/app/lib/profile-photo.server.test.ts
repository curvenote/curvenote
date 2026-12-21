// eslint-disable-next-line import/no-extraneous-dependencies
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { dbSetPhoto, photoProviderOf } from './profile-photo.server';

const stored = vi.hoisted(() => ({ data: {} as Record<string, any> }));

vi.mock('@curvenote/scms-server', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getPrismaClient: async () => {
    const tx = {
      $queryRaw: async () => [],
      user: {
        findUniqueOrThrow: async () => ({ data: stored.data }),
        update: async ({ data }: { data: { data: Record<string, any> } }) => {
          stored.data = data.data;
        },
      },
    };
    return { $transaction: async (run: (t: typeof tx) => unknown) => run(tx) };
  },
}));

const savedAt = '2026-12-08T10:00:00.000Z';
const framing = { zoom: 1, x: 0, y: 0, background: null };

describe('photoProviderOf', () => {
  test('gives the provider the photo came from', () => {
    const photoSource = { provider: 'github', savedAt: '2026-12-08T10:00:00.000Z' };
    expect(photoProviderOf({ profile: { photo: 'p', photoSource } })).toBe('github');
  });

  test.each([[{ profile: { photo: 'p' } }], [{}], [null], [undefined]])(
    'is null for %j',
    (userData) => {
      expect(photoProviderOf(userData)).toBeNull();
    },
  );
});

describe('dbSetPhoto and the photo source', () => {
  beforeEach(() => {
    stored.data = {
      profile: {
        photo: 'old.webp',
        photoOriginal: 'old-original.webp',
        photoSource: { provider: 'google', savedAt },
      },
    };
  });

  test('keeps the source when a photo is reframed from the original already kept', async () => {
    await dbSetPhoto('u1', { photo: 'new.webp', framing });
    expect(stored.data.profile.photo).toBe('new.webp');
    expect(stored.data.profile.photoOriginal).toBe('old-original.webp');
    expect(stored.data.profile.photoSource).toEqual({ provider: 'google', savedAt });
  });

  test('clears the source when a new image is uploaded', async () => {
    await dbSetPhoto('u1', { photo: 'new.webp', original: 'new-original.webp', framing });
    expect(stored.data.profile.photoSource).toBeUndefined();
  });

  test('sets the source when a linked photo is saved', async () => {
    const source = { provider: 'github', savedAt };
    await dbSetPhoto('u1', { photo: 'new.webp', original: 'new-original.webp', framing, source });
    expect(stored.data.profile.photoSource).toEqual(source);
  });

  test('clears the source when the photo is removed', async () => {
    await dbSetPhoto('u1', null);
    expect(stored.data.profile.photoSource).toBeUndefined();
  });
});
