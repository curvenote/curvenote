import type { PeerIntegration } from '@curvenote/scms-peer';
import { DIRECTIONS } from './directions';

export type StopCopy = { action: string; title: string; description: string };

type StopCopyInput = { integration: PeerIntegration; host: string; canDeactivate: boolean };

export function stopCopy({ integration, host, canDeactivate }: StopCopyInput): StopCopy {
  const parts = DIRECTIONS[integration].stop(host);
  const sentences = [parts.refused, parts.kept];
  if (canDeactivate) {
    sentences.push('To stop for a while, deactivate it instead.');
  }
  return { action: parts.action, title: parts.title, description: sentences.join(' ') };
}
