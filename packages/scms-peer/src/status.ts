import { z } from 'zod';
import { statusMessageSchema, type StatusMessage } from './messages.js';
import { parseWith, positiveInteger, text, type Parsed } from './parsed.js';

export type StatusQuery = { aRef: string; version: number };

export type StatusReply = { messages: StatusMessage[] };

const statusQuerySchema = z.object({
  aRef: text('aRef'),
  version: positiveInteger('version'),
});

const statusReplySchema = z.object({
  messages: z.array(statusMessageSchema, { error: 'messages must be a list' }),
});

export function parseStatusQuery(value: unknown): Parsed<StatusQuery> {
  return parseWith(statusQuerySchema, value);
}

export function parseStatusReply(value: unknown): Parsed<StatusReply> {
  return parseWith(statusReplySchema, value);
}
