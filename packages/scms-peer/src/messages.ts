import { z } from 'zod';
import { parseWith, positiveInteger, text, type Parsed } from './parsed.js';

export const MESSAGE_TYPES = [
  'received',
  'in_screening',
  'changes_requested',
  'accepted',
  'posted',
  'rejected',
  'withdrawn',
  'error',
] as const;

export type MessageType = (typeof MESSAGE_TYPES)[number];

export type StatusMessage = {
  id: string;
  type: string;
  seq: number;
  sentAt: string;
  aRef: string;
  bId: string;
  version: number;
  data: Record<string, unknown>;
};

export const statusMessageSchema = z.object({
  id: text('id'),
  type: text('type'),
  seq: positiveInteger('seq'),
  sentAt: text('sentAt'),
  aRef: text('aRef'),
  bId: text('bId'),
  version: positiveInteger('version'),
  data: z.record(z.string(), z.unknown(), { error: 'data must be an object' }),
});

export function parseStatusMessage(value: unknown): Parsed<StatusMessage> {
  return parseWith(statusMessageSchema, value);
}

export function isMessageType(type: string): type is MessageType {
  return (MESSAGE_TYPES as readonly string[]).includes(type);
}

const REQUIRED_DATA: Partial<Record<MessageType, string[]>> = {
  changes_requested: ['notes'],
  posted: ['doi', 'url'],
  rejected: ['reason'],
  withdrawn: ['reason'],
  error: ['message'],
};

export function messageDataIssues(type: MessageType, data: Record<string, unknown>): string[] {
  const required = REQUIRED_DATA[type] ?? [];
  return required
    .filter((field) => typeof data[field] !== 'string' || data[field] === '')
    .map((field) => `${type} needs ${field}`);
}

export function messageDetail(message: Pick<StatusMessage, 'type' | 'data'>): string | null {
  const { type, data } = message;
  if (type === 'changes_requested') {
    return stringOrNull(data.notes);
  }
  if (type === 'rejected' || type === 'withdrawn') {
    return stringOrNull(data.reason);
  }
  if (type === 'error') {
    return stringOrNull(data.message);
  }
  if (type === 'posted') {
    return `${stringOrNull(data.doi) ?? ''} ${stringOrNull(data.url) ?? ''}`.trim() || null;
  }
  return null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export type MessageAction =
  | { kind: 'none' }
  | { kind: 'note'; note: string }
  | { kind: 'transition'; transition: string; note: string }
  | { kind: 'flag'; note: string };

export type MessageActions = Record<MessageType, MessageAction>;
