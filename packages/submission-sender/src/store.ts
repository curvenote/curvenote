import type { StatusMessage } from '@curvenote/scms-peer';

export type TimelineNote = {
  version: number;
  at: string;
  text: string;
  detail: string | null;
  flagged: boolean;
};

export type SentSubmission = {
  aRef: string;
  bId: string | null;
  currentVersion: number;
  lastAppliedSeq: Record<number, number>;
  notes: TimelineNote[];
};

export type SenderStore = {
  find(aRef: string): Promise<SentSubmission | null>;
  save(submission: SentSubmission): Promise<void>;
  recordMessage(message: StatusMessage): Promise<boolean>;
};
