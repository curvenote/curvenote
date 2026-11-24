/**
 * Canonical display labels for activity types. Used by submission activity feeds
 * (ee/sites) and work timeline (platform/scms) so labels are defined once.
 */
export const ACTIVITY_TYPE_LABELS: Record<string, string> = {
  NEW_SUBMISSION: 'New submission',
  SUBMISSION_KIND_CHANGE: 'Submission kind changed',
  SUBMISSION_DATE_CHANGE: 'Submission publication date changed',
  SUBMISSION_TAGS_CHANGE: 'Submission tags changed',
  SUBMISSION_VERSION_ADDED: 'New submission version',
  SUBMISSION_VERSION_TAG_CHANGE: 'Submission version tag changed',
  SUBMISSION_VERSION_STATUS_CHANGE: 'Submission version status changed',
  SUBMISSION_VERSION_TRANSITION_STARTED: 'Submission version transition started',
  NEW_WORK: 'New Work',
  WORK_VERSION_ADDED: 'New work version',
  DRAFT_WORK_VERSION_STARTED: 'Draft work version started',
  WORK_ARCHIVED: 'Work archived',
  WORK_UNARCHIVED: 'Work unarchived',
  CONVERTER_TASK_STARTED: 'Converter task started',
  CONVERTER_TASK_COMPLETED: 'Converter task completed',
  CONVERTER_TASK_FAILED: 'Converter task failed',
  CHECK_STARTED: 'Check started',
  KIND_CREATED: 'New submission kind',
  KIND_DELETED: 'Submission kind deleted',
  KIND_UPDATED: 'Submission kind updated',
  SITE_CONTENT_UPDATED: 'Site landing content updated',
  SITE_DOI_CONFIG_UPDATED: 'Site DOI configuration updated',
  DOI_REGISTRATION_STARTED: 'DOI registration started',
  DOI_REGISTRATION_COMPLETED: 'DOI registered',
  DOI_REGISTRATION_FAILED: 'DOI registration unsuccessful',
  SITE_DESIGN_UPDATED: 'Site design updated',
  SITE_FONTS_UPDATED: 'Site fonts updated',
  SITE_REDIRECTS_UPDATED: 'Site redirects updated',
  SITE_COMPUTE_UPDATED: 'Site compute updated',
  COMPUTE_HUB_CREATED: 'Compute hub registered',
  COMPUTE_HUB_UPDATED: 'Compute hub updated',
  COMPUTE_HUB_DELETED: 'Compute hub removed',
  SITE_COMPUTE_HUB_ADDED: 'Compute hub added to site',
  SITE_COMPUTE_HUB_REMOVED: 'Compute hub removed from site',
  FONT_LICENSE_VERIFIED: 'Font license verified',
  FONT_LICENSE_UNVERIFIED: 'Font license verification removed',
  COLLECTION_CREATED: 'New collection',
  COLLECTION_DELETED: 'Collection deleted',
  COLLECTION_UPDATED: 'Collection updated',
  FORM_CREATED: 'Form created',
  FORM_DELETED: 'Form deleted',
  FORM_UPDATED: 'Form updated',
  FORM_SUBMITTED: 'Form submitted',
  USER_ENABLED: 'User enabled',
  USER_DISABLED: 'User disabled',
  USER_APPROVED: 'User approved',
  USER_REJECTED: 'User rejected',
  ACCESS_GRANTED: 'Access granted',
  ACCESS_REVOKED: 'Access revoked',
  ROLE_CREATED: 'Role created',
  ROLE_UPDATED: 'Role updated',
  ROLE_DELETED: 'Role deleted',
  ROLE_ASSIGNED: 'Role assigned',
  ROLE_REMOVED: 'Role removed',
};

/** Format check kind id for display (e.g. proofig → Proofig, curvenote-structure → Curvenote structure). */
export function formatCheckKind(checkKind: string): string {
  const normalized = checkKind.replace(/-/g, ' ').toLowerCase();
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

/**
 * Resolve an activity type (and optional data/transition payload) to a display label.
 * Use this in activity feeds and timelines so labels stay in one place.
 * CHECK_STARTED: use options.data?.check?.kind for check kind.
 * CONVERTER_TASK_*: use options.data?.converter?.target (pdf|web); conversion type is internal only.
 * CONVERTER_TASK_FAILED may include data.error.
 */
export function getActivityTypeLabel(
  activityType: string,
  options?: {
    data?: Record<string, unknown> | null;
    transition?: Record<string, unknown> | null;
  },
): string {
  const checkFromData =
    options?.data && typeof (options.data.check as { kind?: string })?.kind === 'string'
      ? (options.data.check as { kind: string }).kind
      : null;
  const checkFromTransition =
    typeof options?.transition?.checkKind === 'string' ? options.transition.checkKind : null;
  const checkKind = checkFromData ?? checkFromTransition;
  if (activityType === 'CHECK_STARTED' && checkKind) {
    return `${formatCheckKind(checkKind)} check started`;
  }
  const converter = options?.data?.converter as { target?: string; type?: string } | undefined;
  if (
    (activityType === 'CONVERTER_TASK_STARTED' ||
      activityType === 'CONVERTER_TASK_COMPLETED' ||
      activityType === 'CONVERTER_TASK_FAILED') &&
    converter
  ) {
    const target = converter.target ?? 'document';
    if (activityType === 'CONVERTER_TASK_STARTED') {
      return `${target} conversion started`;
    }
    if (activityType === 'CONVERTER_TASK_COMPLETED') {
      return `${target} conversion completed`;
    }
    return `${target} conversion failed`;
  }
  if (options?.data?.transition_cancelled === true) {
    const jobType = options.data.job_type;
    if (jobType === 'PUBLISH') return 'Publish failed';
    if (jobType === 'UNPUBLISH') return 'Unpublish failed';
    if (typeof jobType === 'string') return `${jobType.replace(/_/g, ' ').toLowerCase()} failed`;
    return 'Background job failed';
  }
  return ACTIVITY_TYPE_LABELS[activityType] ?? activityType.replace(/_/g, ' ').toLowerCase();
}
