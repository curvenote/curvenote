import type { MessageActions } from '@curvenote/scms-peer';

export const DEFAULT_MESSAGE_ACTIONS: MessageActions = {
  received: { kind: 'transition', transition: 'confirm_receipt', note: 'Receipt confirmed' },
  in_screening: { kind: 'note', note: 'In screening' },
  changes_requested: {
    kind: 'transition',
    transition: 'request_new_version',
    note: 'Changes requested',
  },
  accepted: { kind: 'note', note: 'Accepted' },
  posted: { kind: 'transition', transition: 'publish', note: 'Posted' },
  rejected: { kind: 'transition', transition: 'reject', note: 'Rejected' },
  withdrawn: { kind: 'transition', transition: 'reject', note: 'Withdrawn' },
  error: { kind: 'flag', note: 'The receiver reported an error' },
};
