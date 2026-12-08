-- CreateTable
CREATE TABLE "PeerSentVersion" (
    "id" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "submission_version_id" TEXT NOT NULL,
    "receiver_origin" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "body" TEXT NOT NULL,
    "b_id" TEXT,
    "state" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_applied_seq" INTEGER NOT NULL DEFAULT 0,
    "notes" JSONB NOT NULL DEFAULT '[]',
    "date_created" TEXT NOT NULL,
    "date_modified" TEXT NOT NULL,

    CONSTRAINT "PeerSentVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PeerReceivedSubmission" (
    "id" TEXT NOT NULL,
    "peer_origin" TEXT NOT NULL,
    "a_ref" TEXT NOT NULL,
    "submission_id" TEXT NOT NULL,
    "date_created" TEXT NOT NULL,

    CONSTRAINT "PeerReceivedSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PeerReceivedVersion" (
    "id" TEXT NOT NULL,
    "received_submission_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "body_hash" TEXT NOT NULL,
    "submission_version_id" TEXT NOT NULL,
    "files_state" TEXT NOT NULL,
    "date_created" TEXT NOT NULL,
    "date_modified" TEXT NOT NULL,

    CONSTRAINT "PeerReceivedVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PeerMessage" (
    "id" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "peer_origin" TEXT NOT NULL,
    "message_id" TEXT NOT NULL,
    "a_ref" TEXT NOT NULL,
    "b_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "seq" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "state" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "due_at" TEXT,
    "date_created" TEXT NOT NULL,
    "date_modified" TEXT NOT NULL,

    CONSTRAINT "PeerMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PeerSentVersion_submission_version_id_key" ON "PeerSentVersion"("submission_version_id");

-- CreateIndex
CREATE INDEX "PeerSentVersion_submission_id_idx" ON "PeerSentVersion"("submission_id");

-- CreateIndex
CREATE UNIQUE INDEX "PeerReceivedSubmission_submission_id_key" ON "PeerReceivedSubmission"("submission_id");

-- CreateIndex
CREATE UNIQUE INDEX "PeerReceivedSubmission_peer_origin_a_ref_key" ON "PeerReceivedSubmission"("peer_origin", "a_ref");

-- CreateIndex
CREATE UNIQUE INDEX "PeerReceivedVersion_idempotency_key_key" ON "PeerReceivedVersion"("idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "PeerReceivedVersion_submission_version_id_key" ON "PeerReceivedVersion"("submission_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "PeerReceivedVersion_received_submission_id_version_key" ON "PeerReceivedVersion"("received_submission_id", "version");

-- CreateIndex
CREATE INDEX "PeerMessage_direction_state_due_at_idx" ON "PeerMessage"("direction", "state", "due_at");

-- CreateIndex
CREATE UNIQUE INDEX "PeerMessage_direction_peer_origin_message_id_key" ON "PeerMessage"("direction", "peer_origin", "message_id");

-- CreateIndex
CREATE UNIQUE INDEX "PeerMessage_direction_b_id_version_seq_key" ON "PeerMessage"("direction", "b_id", "version", "seq");

