import * as ui from '../../components/ui/index.js';
import type { ChecksRow } from '../checks.js';

type RecommendedTagProps = {
  row: ChecksRow;
};

export function RecommendedTag({ row }: RecommendedTagProps) {
  if (!row.optional || row.issues.length === 0) {
    return null;
  }
  return <ui.Badge variant="secondary">Recommended</ui.Badge>;
}
