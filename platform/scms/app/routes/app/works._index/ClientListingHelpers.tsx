import type { MY_WORKS_ROLE_IDS } from './listingParams';
import type { WorkCardDBO } from './WorkListItem';

/**
 * A work as My Works lists it
 */
export type MyWorksItem = WorkCardDBO & {
  sites: string[];
};

/**
 * Labels for the role filter
 */
export const ROLE_LABELS: Record<(typeof MY_WORKS_ROLE_IDS)[number], string> = {
  OWNER: 'Owned by me',
  CONTRIBUTOR: 'Collaborating on',
  VIEWER: 'Viewing',
};
