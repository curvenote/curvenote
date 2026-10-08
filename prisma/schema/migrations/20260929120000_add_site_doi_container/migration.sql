-- CreateTable
CREATE TABLE "SiteDoiContainer" (
    "id" TEXT NOT NULL,
    "date_created" TEXT NOT NULL,
    "date_modified" TEXT NOT NULL,
    "site_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "abbrev_title" TEXT,
    "doi" TEXT NOT NULL,
    "issn_electronic" TEXT,
    "issn_print" TEXT,
    "crossref_known" BOOLEAN NOT NULL DEFAULT false,
    "occ" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SiteDoiContainer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SiteDoiContainer_site_id_key" ON "SiteDoiContainer"("site_id");

-- A container DOI names one Crossref title record, so one Site. DOIs are case-insensitive.
-- Raw SQL only: Prisma cannot express an index on an expression.
CREATE UNIQUE INDEX "SiteDoiContainer_doi_lower_key" ON "SiteDoiContainer"(lower("doi"));

-- AddForeignKey
ALTER TABLE "SiteDoiContainer" ADD CONSTRAINT "SiteDoiContainer_site_id_fkey" FOREIGN KEY ("site_id") REFERENCES "Site"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
