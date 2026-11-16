-- AlterTable
ALTER TABLE "Work" ADD COLUMN "archived" BOOLEAN NOT NULL DEFAULT false;

-- Carry over works archived under date_archived. When and who stay on their WORK_ARCHIVED activity.
UPDATE "Work" SET "archived" = true WHERE "date_archived" IS NOT NULL;

-- AlterTable
ALTER TABLE "Work" DROP COLUMN "date_archived";
