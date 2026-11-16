-- SEO for a submission, set by site admins on its SEO page. Each column is null until an
-- admin sets it, and null means "use what the work submitted" (its description, thumbnail
-- and banner). The images are storage paths under sub/<submissionId>/: always in the private
-- bucket, and in the public one while a version is published.

-- AlterTable
ALTER TABLE "Submission" ADD COLUMN "description" TEXT,
ADD COLUMN "thumbnail" TEXT,
ADD COLUMN "banner" TEXT;
