import { ArrowLeft, ArrowRight } from 'lucide-react';
import {
  RECEIVER_INTEGRATION,
  SENDER_INTEGRATION,
  type PeerIntegration,
} from '@curvenote/scms-peer';

export type StopParts = { action: string; title: string; refused: string; kept: string };

export type Direction = {
  label: string;
  Arrow: typeof ArrowRight;
  addButton: string;
  addTitle: string;
  stop: (host: string) => StopParts;
};

export const DIRECTION_ORDER: PeerIntegration[] = [RECEIVER_INTEGRATION, SENDER_INTEGRATION];

export const DIRECTIONS: Record<PeerIntegration, Direction> = {
  [RECEIVER_INTEGRATION]: {
    label: 'We send them submissions',
    Arrow: ArrowRight,
    addButton: 'Send to an SCMS',
    addTitle: 'Send submissions to an SCMS',
    stop: (host) => ({
      action: 'Stop sending',
      title: `Stop sending submissions to ${host}?`,
      refused: `This SCMS will refuse status updates from ${host}, and you can't send them new submissions.`,
      kept: 'Submissions already sent stay as they are.',
    }),
  },
  [SENDER_INTEGRATION]: {
    label: 'They send us submissions',
    Arrow: ArrowLeft,
    addButton: 'Receive from an SCMS',
    addTitle: 'Receive submissions from an SCMS',
    stop: (host) => ({
      action: 'Stop receiving',
      title: `Stop receiving submissions from ${host}?`,
      refused: `This SCMS will refuse new submissions and status checks from ${host}.`,
      kept: 'Submissions already here stay as they are.',
    }),
  },
};
