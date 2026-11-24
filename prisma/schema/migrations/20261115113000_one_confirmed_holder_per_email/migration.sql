-- An email address is confirmed on one account at most: two confirmations at once can't both win.
CREATE UNIQUE INDEX "UserLinkedAccount_confirmed_email_key" ON "UserLinkedAccount"("idAtProvider") WHERE provider = 'email' AND pending = false;
