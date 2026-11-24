-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ActivityType" ADD VALUE 'SITE_COMPUTE_HUB_ADDED';
ALTER TYPE "ActivityType" ADD VALUE 'SITE_COMPUTE_HUB_REMOVED';

-- CreateTable
CREATE TABLE "SiteComputeHubAccess" (
    "id" TEXT NOT NULL,
    "date_created" TEXT NOT NULL,
    "date_modified" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "compute_hub_id" TEXT NOT NULL,

    CONSTRAINT "SiteComputeHubAccess_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteComputeHubAccess_compute_hub_id_idx" ON "SiteComputeHubAccess"("compute_hub_id");

-- CreateIndex
CREATE UNIQUE INDEX "SiteComputeHubAccess_site_id_compute_hub_id_key" ON "SiteComputeHubAccess"("site_id", "compute_hub_id");

-- AddForeignKey
ALTER TABLE "SiteComputeHubAccess" ADD CONSTRAINT "SiteComputeHubAccess_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteComputeHubAccess" ADD CONSTRAINT "SiteComputeHubAccess_compute_hub_id_fkey" FOREIGN KEY ("compute_hub_id") REFERENCES "ComputeHub"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A site keeps the hubs it already uses: each becomes attached to it
INSERT INTO "SiteComputeHubAccess" ("id", "date_created", "date_modified", "site_id", "compute_hub_id")
SELECT gen_random_uuid()::text, now_iso, now_iso, "site_id", "compute_hub_id"
FROM (SELECT DISTINCT "site_id", "compute_hub_id" FROM "SiteComputeHub") AS used,
     (SELECT to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS now_iso) AS clock;
