import type { z } from 'zod';

export function parseEach<T>(schema: z.ZodType<T>, values: unknown): T[] {
  const entries = Array.isArray(values) ? values : [];
  return entries.flatMap((value) => {
    const parsed = schema.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  });
}
