-- CreateTable
CREATE TABLE "EmailSignInThrottle" (
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "window_start" TEXT NOT NULL,

    CONSTRAINT "EmailSignInThrottle_pkey" PRIMARY KEY ("key")
);
