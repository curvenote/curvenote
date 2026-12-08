// eslint-disable-next-line import/no-extraneous-dependencies
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../../prisma.server.js', () => ({
  getPrismaClient: vi.fn(),
}));

import { dbCarryWorkFields } from './carryWorkFields.server.js';

const myst = { title: 'A careful note-taking strategy', license: 'CC0-1.0' };
const finished = {
  title: 'A careful note-taking strategy',
  authors: ['Wang'],
  author_details: [{ name: 'Wang' }],
  metadata: { files: { 'k/paper.pdf': { path: 'k/paper.pdf' } }, 'frontmatter.myst': myst },
  occ: 4,
};

function txWith(writes: object[][]) {
  const findUnique = vi.fn(async () => finished);
  const updateManyAndReturn = vi.fn(async () => (writes.length > 1 ? writes.shift() : writes[0]));
  return { tx: { workVersion: { findUnique, updateManyAndReturn } } as never, updateManyAndReturn };
}

describe('dbCarryWorkFields', () => {
  it("drops the finished version's MyST frontmatter when the new version has none", async () => {
    const { tx, updateManyAndReturn } = txWith([[{ id: 'wv-1' }]]);
    const from = { ...finished, metadata: { files: {} } };

    await dbCarryWorkFields(tx, { from, workVersionId: 'wv-1' });

    expect(updateManyAndReturn).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'wv-1', occ: 4 },
        data: expect.objectContaining({ metadata: { files: finished.metadata.files } }),
      }),
    );
  });

  it('says it could not write when the finished version keeps changing under the write', async () => {
    const { tx, updateManyAndReturn } = txWith([[]]);
    const from = { ...finished, title: 'A careful note-taking strategy in the gut' };

    const carried = await dbCarryWorkFields(tx, { from, workVersionId: 'wv-1' });

    expect(carried).toBe(false);
    expect(updateManyAndReturn).toHaveBeenCalledTimes(5);
  });
});
