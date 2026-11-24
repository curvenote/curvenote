-- Bumping a user's session version ends every session they have open.
ALTER TABLE "User" ADD COLUMN "session_version" INTEGER NOT NULL DEFAULT 0;
