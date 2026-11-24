-- The id of the user's primary `email` linked account, once they have verified one.
ALTER TABLE "User" ADD COLUMN "primary_email" TEXT;
