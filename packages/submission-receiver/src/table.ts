import type { MessageType } from '@curvenote/scms-peer';
import { REVISE_TRANSITION } from './workflow.js';

export const TRANSITION_MESSAGE_TYPES = [
  'in_screening',
  'changes_requested',
  'accepted',
  'posted',
  'rejected',
  'withdrawn',
] as const satisfies readonly MessageType[];

export type TransitionMessageType = (typeof TRANSITION_MESSAGE_TYPES)[number];

export type TransitionMessages = Record<string, TransitionMessageType | null>;

export const DEFAULT_TRANSITION_MESSAGES: TransitionMessages = {
  process: null,
  start_screening: 'in_screening',
  request_changes: 'changes_requested',
  [REVISE_TRANSITION]: null,
  accept: 'accepted',
  post: 'posted',
  reject: 'rejected',
  withdraw: 'withdrawn',
  withdraw_after_changes: 'withdrawn',
};
