-- CreateTable
CREATE TABLE "EmailSignIn" (
    "email" TEXT NOT NULL,
    "nonce_hash" TEXT,
    "code_hash" TEXT,
    "issued_at" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "window_start" TEXT,
    "last_sent_at" TEXT,
    "sends" INTEGER NOT NULL DEFAULT 0,
    "sends_window_start" TEXT,

    CONSTRAINT "EmailSignIn_pkey" PRIMARY KEY ("email")
);
