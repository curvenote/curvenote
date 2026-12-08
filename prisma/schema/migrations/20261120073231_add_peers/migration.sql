-- CreateEnum
CREATE TYPE "PeerStatus" AS ENUM ('INACTIVE', 'ACTIVE');

-- CreateTable
CREATE TABLE "Peer" (
    "id" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "integration" TEXT NOT NULL,
    "status" "PeerStatus" NOT NULL DEFAULT 'INACTIVE',
    "created_by_id" TEXT NOT NULL,
    "date_created" TEXT NOT NULL,
    "date_modified" TEXT NOT NULL,

    CONSTRAINT "Peer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PeerTokenUse" (
    "issuer" TEXT NOT NULL,
    "jti" TEXT NOT NULL,
    "expires_at" TEXT NOT NULL,
    "date_created" TEXT NOT NULL,

    CONSTRAINT "PeerTokenUse_pkey" PRIMARY KEY ("issuer","jti")
);

-- CreateIndex
CREATE UNIQUE INDEX "Peer_origin_integration_key" ON "Peer"("origin", "integration");

-- CreateIndex
CREATE INDEX "PeerTokenUse_expires_at_idx" ON "PeerTokenUse"("expires_at");
