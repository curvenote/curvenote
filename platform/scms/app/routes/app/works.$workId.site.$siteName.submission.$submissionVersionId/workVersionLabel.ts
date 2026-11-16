import { formatDate } from '@curvenote/scms-core';

type WorkVersionLabelParts = {
  draft?: boolean;
  versionNumber?: number;
  date?: string;
};

export function workVersionLabel({ draft, versionNumber, date }: WorkVersionLabelParts): string {
  const parts: string[] = [];
  if (draft) {
    parts.push('Draft');
  }
  if (versionNumber) {
    parts.push(`v${versionNumber}`);
  }
  if (date) {
    parts.push(formatDate(date));
  }
  return parts.join(' · ');
}
