/**
 * A pgmq job message carries a queue stamp (`api.machineTokenFormats.queue: stamp`) or a
 * legacy handshake. When both are present the stamp decides and the handshake is ignored.
 */
export type JobQueueMessage = { job_id: string; job_type: string } & (
  { handshake: string; stamp?: undefined } | { stamp: string; handshake?: undefined }
);

export type JobQueueSendOptions = {
  idempotencyKey: string;
};

export type JobQueueSendResult = {
  messageId: string;
};

export type JobQueueDeliveryMetadata = {
  deliveryCount: number;
  messageId: string;
};

export type QueueReadResult = {
  message: JobQueueMessage;
  metadata: JobQueueDeliveryMetadata;
  /** pgmq message id, passed back to ack. */
  msgId: bigint;
};

export type QueueDeadLetterHandler = (entry: QueueReadResult) => Promise<void>;

/** A read-only view of a queued message for admin/monitoring (not a consume). */
export type QueuePeekEntry = {
  messageId: string;
  jobId: string;
  jobType: string;
  /** pgmq read_ct: number of times the message has been read (delivery attempts). */
  deliveryCount: number;
  /** ISO timestamp the message was enqueued, when known. */
  enqueuedAt: string | null;
  /** ISO timestamp the message next becomes visible (pgmq vt), when known. */
  visibleAt: string | null;
  /** True when the message is currently leased/being processed (vt in the future). */
  inFlight: boolean;
};
