-- CreateEnum
CREATE TYPE "ComputeHubKind" AS ENUM ('BINDERHUB', 'JUPYTERHUB');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ActivityType" ADD VALUE 'SITE_COMPUTE_UPDATED';
ALTER TYPE "ActivityType" ADD VALUE 'COMPUTE_HUB_CREATED';
ALTER TYPE "ActivityType" ADD VALUE 'COMPUTE_HUB_UPDATED';
ALTER TYPE "ActivityType" ADD VALUE 'COMPUTE_HUB_DELETED';

-- CreateTable
CREATE TABLE "ComputeHub" (
    "id" TEXT NOT NULL,
    "date_created" TEXT NOT NULL,
    "date_modified" TEXT NOT NULL,
    "kind" "ComputeHubKind" NOT NULL,
    "url" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "icon" TEXT,
    "client_proxy_url" TEXT,
    "git_puller_target_path" TEXT,

    CONSTRAINT "ComputeHub_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteComputeHub" (
    "id" TEXT NOT NULL,
    "date_created" TEXT NOT NULL,
    "date_modified" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "compute_hub_id" TEXT NOT NULL,
    "kind_id" TEXT,

    CONSTRAINT "SiteComputeHub_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ComputeHub_kind_url_key" ON "ComputeHub"("kind", "url");

-- CreateIndex
CREATE INDEX "SiteComputeHub_compute_hub_id_idx" ON "SiteComputeHub"("compute_hub_id");

-- CreateIndex
CREATE UNIQUE INDEX "SiteComputeHub_site_id_kind_id_key" ON "SiteComputeHub"("site_id", "kind_id");

-- AddForeignKey
ALTER TABLE "SiteComputeHub" ADD CONSTRAINT "SiteComputeHub_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "Site"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteComputeHub" ADD CONSTRAINT "SiteComputeHub_compute_hub_id_fkey" FOREIGN KEY ("compute_hub_id") REFERENCES "ComputeHub"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteComputeHub" ADD CONSTRAINT "SiteComputeHub_kind_id_fkey" FOREIGN KEY ("kind_id") REFERENCES "SubmissionKind"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- A site uses at most one hub for itself (kind_id null). Postgres treats NULLs as distinct, so
-- "SiteComputeHub_site_id_kind_id_key" only covers the per-kind rows. Raw SQL because Prisma
-- cannot express partial indexes.
CREATE UNIQUE INDEX "SiteComputeHub_site_key" ON "SiteComputeHub"("site_id") WHERE "kind_id" IS NULL;
