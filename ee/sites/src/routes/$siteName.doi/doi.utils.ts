import { SITE_DOI_CONFIG_MODE, SITE_DOI_CONFIG_STATUS } from '@curvenote/scms-core';
import type { DoiField, JournalMatchDTO, SiteDoiConfigDTO } from '../../backend/doi/types.js';

/** What the `doi` action answers; every card types its fetcher with it. */
export type DoiActionData = {
  error?: string;
  info?: string;
  field?: DoiField;
  matches?: JournalMatchDTO[];
  doi?: string;
};

/** Where a Site asks about DOI registration. */
export const CONTACT_SALES_URL = 'https://curvenote.com/contact';
export const CROSSREF_MEMBERSHIP_URL = 'https://www.crossref.org/membership/';
const EXAMPLE_DOI_SUFFIX = 'kfmr3846';
export const EXAMPLE_OWN_PREFIX = '10.5555';

export function exampleDoi(prefix: string): string {
  return `${prefix}/${EXAMPLE_DOI_SUFFIX}`;
}

type ResetConfirmDescriptionArgs = {
  siteTitle: string;
  journalTitle?: string;
  journalKinds: string[];
};

export function resetConfirmDescription({
  siteTitle,
  journalTitle,
  journalKinds,
}: ResetConfirmDescriptionArgs): string {
  let removes = 'This removes the DOI setup.';
  let kinds = 'Eligible Submission Kinds are kept.';
  if (journalTitle) {
    removes = `This removes the DOI setup and the journal "${journalTitle}". You can set the journal up again afterwards.`;
    if (journalKinds.length > 0) {
      kinds = `Eligible Submission Kinds are kept, but ${journalKinds.join(', ')} will need a journal again.`;
    }
  }
  return `"${siteTitle}" goes back to the first-time setup. ${removes} ${kinds} Reset only works while the Site has no DOIs at Crossref or being registered.`;
}

type RegistrationFooterAction = 'reset' | 'support' | null;

/**
 * A system admin resets from Advanced actions. A site admin can reset until Curvenote links the
 * role of their own prefix; after that, only support can change it.
 */
export function registrationFooterAction(
  config: Pick<SiteDoiConfigDTO, 'mode' | 'role'>,
  canManageDoiRoles: boolean,
): RegistrationFooterAction {
  if (canManageDoiRoles) {
    return null;
  }
  if (config.mode === SITE_DOI_CONFIG_MODE.CUSTOM_PREFIX && config.role) {
    return 'support';
  }
  return 'reset';
}

type BadgeVariant = 'orange' | 'green' | 'destructive' | 'secondary';

export function statusPresentation(status: string): {
  label: string;
  variant: BadgeVariant;
  description: string;
} {
  if (status === SITE_DOI_CONFIG_STATUS.PENDING_ROLE) {
    return {
      label: 'Waiting for Crossref role',
      variant: 'orange',
      description:
        'DOIs can be registered once your organization gives Curvenote access at Crossref.',
    };
  }
  if (status === SITE_DOI_CONFIG_STATUS.ACTIVE) {
    return {
      label: 'Active',
      variant: 'green',
      description: '',
    };
  }
  return { label: status, variant: 'secondary', description: '' };
}

export function methodLabel(mode: string): string {
  return mode === SITE_DOI_CONFIG_MODE.CURVENOTE_PREFIX
    ? 'Curvenote-managed'
    : 'Organization-managed';
}

export const DOI_VERSIONING_DOCS_URL = 'https://docs.curvenote.com/publish';
