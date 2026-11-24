-- RateLimitCounter: fixed-window request counters for the jobs API rate limit, one
-- row per (key, window). UNLOGGED: no WAL, so cheaper writes; a crash empties it, which only resets
-- the windows. A new, empty table, so a plain index is fine.
--
-- Row level security is left off, like every other table here: the app connects as the table's
-- owner.
SET lock_timeout = '5s';

-- CreateTable
CREATE UNLOGGED TABLE "RateLimitCounter" (
    "key" TEXT NOT NULL,
    "window_start" BIGINT NOT NULL,
    "count" INTEGER NOT NULL,
    "expires_at" BIGINT NOT NULL,
    CONSTRAINT "RateLimitCounter_pkey" PRIMARY KEY ("key","window_start")
);

-- CreateIndex
CREATE INDEX "RateLimitCounter_expires_at_idx" ON "RateLimitCounter"("expires_at");

-- lock_timeout is session-level: reset it for the next migration
RESET lock_timeout;
