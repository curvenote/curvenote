/**
 * The stores the rate limits count in, on their own so a counter can be used without
 * the rest of the jobs API's limits: the link metadata request limit runs inside job handlers,
 * which must not import the route code that reads handshakes.
 */
import { getPrismaClient } from '../prisma.server.js';

/** Increments and returns the count for (key, windowStart). */
export interface RateLimitStore {
  hit(key: string, windowStart: number, windowSeconds: number): Promise<number>;
}

const DEFAULT_MAX_KEYS = 10_000;

/** Per process only. Keeps at most `maxKeys` (key, window) entries, dropping expired ones first. */
export class MemoryRateLimitStore implements RateLimitStore {
  private readonly maxKeys: number;
  private readonly entries = new Map<string, { count: number; expiresAt: number }>();

  constructor(opts: { maxKeys?: number } = {}) {
    this.maxKeys = opts.maxKeys ?? DEFAULT_MAX_KEYS;
  }

  async hit(key: string, windowStart: number, windowSeconds: number): Promise<number> {
    const id = `${windowStart}:${key}`;
    const entry = this.entries.get(id);
    if (entry) {
      entry.count += 1;
      return entry.count;
    }
    if (this.entries.size >= this.maxKeys) this.evict(windowStart);
    this.entries.set(id, { count: 1, expiresAt: windowStart + 2 * windowSeconds });
    return 1;
  }

  /** Entries held now. */
  size(): number {
    return this.entries.size;
  }

  private evict(now: number) {
    for (const [id, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(id);
    }
    // Still full: drop the oldest entries (a Map keeps insertion order)
    for (const id of this.entries.keys()) {
      if (this.entries.size < this.maxKeys) break;
      this.entries.delete(id);
    }
  }
}

/** Rows a cleanup is run for: about 1 hit in 200. */
const CLEANUP_PROBABILITY = 1 / 200;

/**
 * One upsert per hit (a single statement, so it works through the transaction pooler and counts
 * atomically across connections); deletes expired rows on about 1 hit in 200.
 */
export function postgresRateLimitStore(
  getPrisma: typeof getPrismaClient = getPrismaClient,
): RateLimitStore {
  return {
    async hit(key, windowStart, windowSeconds) {
      const prisma = await getPrisma();
      const rows = await prisma.$queryRaw<{ count: number | bigint }[]>`
        INSERT INTO "RateLimitCounter" ("key", "window_start", "count", "expires_at")
        VALUES (${key}, ${BigInt(windowStart)}, 1, ${BigInt(windowStart + 2 * windowSeconds)})
        ON CONFLICT ("key", "window_start") DO UPDATE SET "count" = "RateLimitCounter"."count" + 1
        RETURNING "count"`;
      if (Math.random() < CLEANUP_PROBABILITY) {
        await prisma.$executeRaw`
          DELETE FROM "RateLimitCounter" WHERE "expires_at" < ${BigInt(windowStart)}`.catch(
          () => undefined,
        );
      }
      return Number(rows[0].count);
    },
  };
}
