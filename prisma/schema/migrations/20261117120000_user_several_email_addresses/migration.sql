-- A user can have several email addresses, each its own `email` linked account. Other providers
-- keep one linked account per user; each email address is on a user once.
DROP INDEX "UserLinkedAccount_provider_user_id_key";

CREATE UNIQUE INDEX "UserLinkedAccount_provider_user_id_key" ON "UserLinkedAccount"("provider", "user_id") WHERE provider <> 'email';

CREATE UNIQUE INDEX "UserLinkedAccount_user_id_email_key" ON "UserLinkedAccount"("user_id", "idAtProvider") WHERE provider = 'email';
