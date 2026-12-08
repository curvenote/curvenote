-- LinkMetadata: a cache of what a source (doi.org, for DOIs) says about a DOI or link we don't host,
-- one row per normalized key, with the source's raw response. Nothing points at a row. A logged
-- table: losing it would cost a refetch of every row. A new, empty table, so nothing to lock for long.
SET lock_timeout = '5s';

-- CreateTable
CREATE TABLE "LinkMetadata" (
    "key" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "data" JSONB,
    "fetched_at" TEXT NOT NULL,
    "expires_at" TEXT,
    CONSTRAINT "LinkMetadata_pkey" PRIMARY KEY ("key")
);

-- lock_timeout is session-level: reset it for the next migration
RESET lock_timeout;
