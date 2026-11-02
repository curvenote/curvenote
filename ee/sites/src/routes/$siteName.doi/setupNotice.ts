import { SITE_DOI_CONFIG_STATUS } from '@curvenote/scms-core';
import { kindLacksDois } from '../../backend/doi/contentTypes.js';
import type { EligibleKindDTO } from '../../backend/doi/types.js';

export type DoiSetupNotice =
  | { kind: 'return_after_setup' }
  | { kind: 'choose_kinds' }
  | { kind: 'set_up'; backUrl: string | null }
  | { kind: 'awaiting_role'; backUrl: string }
  | null;

type DoiSetupNoticeInput = {
  status: string | null;
  kinds: EligibleKindDTO[];
  backUrl: string | null;
  justSetUp: boolean;
};

export function isDoiSetUp(status: string | null, kinds: EligibleKindDTO[]): boolean {
  if (status !== SITE_DOI_CONFIG_STATUS.ACTIVE) {
    return false;
  }
  return kinds.some(
    (kind) => !kindLacksDois({ doiSetupStatus: status, kindDoiContentType: kind.doiContentType }),
  );
}

export function doiSetupNotice({
  status,
  kinds,
  backUrl,
  justSetUp,
}: DoiSetupNoticeInput): DoiSetupNotice {
  if (status === null) {
    return backUrl ? { kind: 'return_after_setup' } : null;
  }
  if (status === SITE_DOI_CONFIG_STATUS.PENDING_ROLE) {
    return backUrl ? { kind: 'awaiting_role', backUrl } : null;
  }
  if (status !== SITE_DOI_CONFIG_STATUS.ACTIVE) {
    return null;
  }
  if (!isDoiSetUp(status, kinds)) {
    return { kind: 'choose_kinds' };
  }
  if (backUrl || justSetUp) {
    return { kind: 'set_up', backUrl };
  }
  return null;
}
