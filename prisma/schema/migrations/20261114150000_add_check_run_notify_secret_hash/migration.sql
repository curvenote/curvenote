-- The SHA-256 hex of each check run's notify capability. Nullable, so existing rows
-- and code that never mints a capability are unaffected.
SET lock_timeout = '5s';

-- AlterTable
ALTER TABLE "CheckServiceRun" ADD COLUMN "notify_secret_hash" TEXT;

-- lock_timeout is session-level: reset it for the migrations that run after this one
RESET lock_timeout;
