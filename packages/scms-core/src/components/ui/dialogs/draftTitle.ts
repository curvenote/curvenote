import { formatDate } from '../../../utils/formatDate.js';
import type { DraftWork } from './types.js';

export function draftTitle(
  draft: Pick<DraftWork, 'workTitle' | 'dateCreated'>,
  objectLabel: string,
): string {
  if (draft.workTitle) {
    return draft.workTitle;
  }
  return `Untitled ${objectLabel}, started ${formatDate(draft.dateCreated)}`;
}
