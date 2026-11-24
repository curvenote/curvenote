-- Job.token_details: the authorization_details a worker's job token carries and the
-- job's token_version at dispatch, written when the job type is dispatched for exchange
-- (api.platformIdentity.dispatch both or exchange). An exchange mints exactly these, or fewer.
-- Server-only: never in a DTO, never written by PATCH. A nullable column with no default is a
-- catalogue-only change: no table rewrite, and the lock is held for a moment only.
SET lock_timeout = '5s';

-- AlterTable
ALTER TABLE "Job" ADD COLUMN "token_details" JSONB;

-- lock_timeout is session-level: reset it for the next migration
RESET lock_timeout;
