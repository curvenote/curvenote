-- Job.token_version: bumping it revokes every job token of the job.
-- Adding a NOT NULL column with a constant default is a catalogue-only change on Postgres 11+:
-- no table rewrite; the lock is brief. lock_timeout makes the deploy fail fast instead of
-- queueing behind a long transaction.
SET lock_timeout = '5s';

-- AlterTable
ALTER TABLE "Job" ADD COLUMN "token_version" INTEGER NOT NULL DEFAULT 1;

RESET lock_timeout;
