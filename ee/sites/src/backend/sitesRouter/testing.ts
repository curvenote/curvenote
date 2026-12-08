// eslint-disable-next-line import/no-extraneous-dependencies
import { vi } from 'vitest';

type ObjectRow = {
  id: string;
  type: string;
  date_created: string;
  date_modified: string;
  created_by_id: string | null;
  data: unknown;
  occ: number;
};

type DomainRow = {
  hostname: string;
  default: boolean;
  site: { id: string; name: string; title: string; private: boolean };
};

function prismaError(code: string, message: string) {
  return Object.assign(new Error(message), { code });
}

function matches(row: ObjectRow, where: { id?: string; type?: string }) {
  return (
    (where.id === undefined || row.id === where.id) &&
    (where.type === undefined || row.type === where.type)
  );
}

/** An in-memory stand-in for the Prisma calls the sites router makes. */
export function fakePrisma(seed: { objects?: ObjectRow[]; domains?: DomainRow[] } = {}) {
  const objects = new Map((seed.objects ?? []).map((row) => [row.id, { ...row }]));
  const domains = seed.domains ?? [];
  const prisma = {
    objects,
    object: {
      findMany: vi.fn(async ({ where }: any) =>
        [...objects.values()]
          .filter((r) => matches(r, where))
          .sort((a, b) => a.id.localeCompare(b.id)),
      ),
      findUnique: vi.fn(async ({ where }: any) => {
        const row = objects.get(where.id);
        return row && matches(row, where) ? row : null;
      }),
      create: vi.fn(async ({ data }: any) => {
        if (objects.has(data.id))
          throw prismaError('P2002', 'Unique constraint failed on the fields: (`id`)');
        objects.set(data.id, { created_by_id: null, ...data });
        return { id: data.id };
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const row = objects.get(where.id);
        if (!row || !matches(row, where)) throw prismaError('P2025', 'Record to update not found');
        Object.assign(row, { ...data, occ: row.occ + 1 });
        return { id: row.id };
      }),
      delete: vi.fn(async ({ where }: any) => {
        const row = objects.get(where.id);
        if (!row || !matches(row, where))
          throw prismaError('P2025', 'Record to delete does not exist');
        objects.delete(where.id);
        return { id: row.id };
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        const ids = [...objects.values()].filter((r) => matches(r, where)).map((r) => r.id);
        for (const id of ids) objects.delete(id);
        return { count: ids.length };
      }),
    },
    domain: {
      findMany: vi.fn(async ({ where }: any) =>
        domains.filter((d) =>
          (where.OR as { hostname: { equals: string; mode: 'insensitive' } }[]).some(
            ({ hostname }) => hostname.equals.toLowerCase() === d.hostname.toLowerCase(),
          ),
        ),
      ),
    },
    $transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
  };
  return prisma;
}

export function routeRow(slug: string, data: unknown, type = 'sites-router'): ObjectRow {
  return {
    id: `${type}:${slug}`,
    type,
    date_created: '2026-01-01T00:00:00.000Z',
    date_modified: '2026-01-01T00:00:00.000Z',
    created_by_id: 'user-1',
    data,
    occ: 0,
  };
}
