-- CreateTable
CREATE TABLE "SiteDoiAuthor" (
    "id" TEXT NOT NULL,
    "date_created" TEXT NOT NULL,
    "date_modified" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalized_name" TEXT NOT NULL,
    "type" TEXT NOT NULL,

    CONSTRAINT "SiteDoiAuthor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SiteDoiAuthor_site_id_normalized_name_idx" ON "SiteDoiAuthor"("site_id", "normalized_name");

-- CreateIndex
CREATE UNIQUE INDEX "SiteDoiAuthor_site_id_name_key" ON "SiteDoiAuthor"("site_id", "name");

-- AddForeignKey
ALTER TABLE "SiteDoiAuthor" ADD CONSTRAINT "SiteDoiAuthor_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
