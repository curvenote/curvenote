import type { StatusMessage, SubmitFile } from '@curvenote/scms-peer';

export type ReceivedVersion = {
  version: number;
  idempotencyKey: string;
  bodyHash: string;
  metadata: Record<string, unknown>;
  files: SubmitFile[];
  filesState: 'waiting' | 'fetching' | 'fetched' | 'failed';
};

export type SettledFiles = 'fetched' | 'failed';

export type ReceivedSubmission = {
  bId: string;
  aRef: string;
  peerOrigin: string;
  versions: ReceivedVersion[];
};

export type OutboxMessage = {
  message: StatusMessage;
  peerOrigin: string;
  state: 'pending' | 'sending' | 'sent' | 'failed';
  attempts: number;
  dueAt: number;
};

export type ReceiverStore = {
  findByBId(bId: string): Promise<ReceivedSubmission | null>;
  findByARef(peerOrigin: string, aRef: string): Promise<ReceivedSubmission | null>;
  findByKey(
    idempotencyKey: string,
  ): Promise<{ submission: ReceivedSubmission; version: ReceivedVersion } | null>;
  addVersion(
    submission: Omit<ReceivedSubmission, 'versions'>,
    version: ReceivedVersion,
  ): Promise<boolean>;
  updateVersion(bId: string, version: ReceivedVersion): Promise<void>;
  claimFiles(bId: string, version: number): Promise<boolean>;
  releaseFiles(bId: string, version: number): Promise<void>;
  settleFiles(bId: string, version: number, state: SettledFiles): Promise<boolean>;
  enqueue(
    message: Omit<StatusMessage, 'seq'>,
    entry: { peerOrigin: string; dueAt: number },
  ): Promise<OutboxMessage>;
  claimDue(now: number): Promise<OutboxMessage[]>;
  updateEntry(entry: OutboxMessage): Promise<void>;
  outbox(): Promise<OutboxMessage[]>;
  messagesFor(bId: string, version: number): Promise<StatusMessage[]>;
};
