-- A journal Crossref knows by its ISSN alone has no title-level DOI.
-- The lower("doi") unique index stays: Postgres treats NULLs as distinct.
ALTER TABLE "SiteDoiContainer" ALTER COLUMN "doi" DROP NOT NULL;
