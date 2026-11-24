-- CreateTable
CREATE TABLE "WorkRelation" (
    "id" TEXT NOT NULL,
    "date_created" TEXT NOT NULL,
    "date_modified" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "from_work_id" TEXT,
    "from_work_version_id" TEXT,
    "from_identifier" TEXT,
    "from_identifier_type" TEXT,
    "to_work_id" TEXT,
    "to_work_version_id" TEXT,
    "to_identifier" TEXT,
    "to_identifier_type" TEXT,
    "created_by_id" TEXT NOT NULL,

    CONSTRAINT "WorkRelation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WorkRelation_from_work_id_idx" ON "WorkRelation"("from_work_id");

-- CreateIndex
CREATE INDEX "WorkRelation_to_work_id_type_idx" ON "WorkRelation"("to_work_id", "type");

-- CreateIndex
CREATE INDEX "WorkRelation_from_identifier_type_from_identifier_idx" ON "WorkRelation"("from_identifier_type", "from_identifier");

-- CreateIndex
CREATE INDEX "WorkRelation_to_identifier_type_to_identifier_idx" ON "WorkRelation"("to_identifier_type", "to_identifier");

-- CreateIndex
CREATE INDEX "WorkRelation_from_work_version_id_idx" ON "WorkRelation"("from_work_version_id");

-- CreateIndex
CREATE INDEX "WorkRelation_to_work_version_id_idx" ON "WorkRelation"("to_work_version_id");

-- AddForeignKey
ALTER TABLE "WorkRelation" ADD CONSTRAINT "WorkRelation_from_work_id_fkey" FOREIGN KEY ("from_work_id") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkRelation" ADD CONSTRAINT "WorkRelation_from_work_version_id_fkey" FOREIGN KEY ("from_work_version_id") REFERENCES "WorkVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkRelation" ADD CONSTRAINT "WorkRelation_to_work_id_fkey" FOREIGN KEY ("to_work_id") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkRelation" ADD CONSTRAINT "WorkRelation_to_work_version_id_fkey" FOREIGN KEY ("to_work_version_id") REFERENCES "WorkVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkRelation" ADD CONSTRAINT "WorkRelation_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- One edge per (from, type, to), where each end is a hosted work or an identifier. A partial index
-- for each pair of ends rather than one unique over every end column: an end's work or identifier
-- is often null, and Postgres treats nulls as distinct, so a plain unique would let a re-ingest
-- insert the same edge again. Two identifiers is ruled out by WorkRelation_one_hosted_check.
CREATE UNIQUE INDEX "WorkRelation_hosted_key" ON "WorkRelation"("from_work_id", "type", "to_work_id")
  WHERE "from_work_id" IS NOT NULL AND "to_work_id" IS NOT NULL;

CREATE UNIQUE INDEX "WorkRelation_to_external_key" ON "WorkRelation"("from_work_id", "type", "to_identifier_type", "to_identifier")
  WHERE "from_work_id" IS NOT NULL AND "to_work_id" IS NULL;

CREATE UNIQUE INDEX "WorkRelation_from_external_key" ON "WorkRelation"("from_identifier_type", "from_identifier", "type", "to_work_id")
  WHERE "from_work_id" IS NULL AND "to_work_id" IS NOT NULL;

-- Each end is a hosted work (with, optionally, the version it was at) or an external identifier
-- with its type: one or the other, never both and never neither. A hosted work's DOI is on the
-- work, not on the edge.
ALTER TABLE "WorkRelation" ADD CONSTRAINT "WorkRelation_from_end_check"
  CHECK (("from_work_id" IS NOT NULL AND "from_identifier" IS NULL AND "from_identifier_type" IS NULL)
      OR ("from_work_id" IS NULL AND "from_work_version_id" IS NULL
          AND "from_identifier" IS NOT NULL AND "from_identifier_type" IS NOT NULL));

ALTER TABLE "WorkRelation" ADD CONSTRAINT "WorkRelation_to_end_check"
  CHECK (("to_work_id" IS NOT NULL AND "to_identifier" IS NULL AND "to_identifier_type" IS NULL)
      OR ("to_work_id" IS NULL AND "to_work_version_id" IS NULL
          AND "to_identifier" IS NOT NULL AND "to_identifier_type" IS NOT NULL));

-- At least one end is a work we host: an edge between two identifiers isn't ours to keep.
ALTER TABLE "WorkRelation" ADD CONSTRAINT "WorkRelation_one_hosted_check"
  CHECK ("from_work_id" IS NOT NULL OR "to_work_id" IS NOT NULL);

-- A work does not relate to itself.
ALTER TABLE "WorkRelation" ADD CONSTRAINT "WorkRelation_not_self_check"
  CHECK ("from_work_id" IS NULL OR "to_work_id" IS NULL OR "to_work_id" <> "from_work_id");
