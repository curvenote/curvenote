-- ActivityType: an owner archived or unarchived a work
ALTER TYPE "ActivityType" ADD VALUE 'WORK_ARCHIVED';
ALTER TYPE "ActivityType" ADD VALUE 'WORK_UNARCHIVED';

-- AlterTable
ALTER TABLE "Work" ADD COLUMN "date_archived" TEXT;
