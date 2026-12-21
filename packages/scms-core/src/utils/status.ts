import { JobStatus } from '@curvenote/scms-db';

/** Semantic banner tone. Pending and published keep accent; other states are muted. */
export function getStatusBannerTone(status: string | undefined) {
  const normalized = status?.toUpperCase();
  if (normalized === 'PENDING') {
    return 'pending';
  }
  if (normalized === 'PUBLISHED') {
    return 'published';
  }
  return 'neutral';
}

export function getStatusDotClasses(status: JobStatus | string) {
  switch (status) {
    case 'INCOMPLETE':
    case 'DRAFT':
    case JobStatus.QUEUED:
    case 'RETRACTED':
    case 'UNPUBLISHED':
      return 'bg-neutral-400';
    case 'IN_REVIEW':
    case 'APPROVED':
      return 'bg-sky-500';
    case JobStatus.RUNNING:
    case 'PENDING':
    case 'PUBLISHING':
    case 'UNPUBLISHING':
      return 'bg-orange-500';
    case JobStatus.COMPLETED:
    case 'PUBLISHED':
      return 'bg-green-500';
    case JobStatus.FAILED:
    case 'REJECTED':
      return 'bg-red-500';
  }

  return 'bg-neutral-400';
}

/** Ring/background accent for compact timeline chips (site badges, submission rows). */
export function getStatusRingClasses(statusTags?: string[]) {
  if (!statusTags?.length) {
    return 'ring-border bg-muted/40';
  }

  const hasEnd = statusTags.includes('end');
  const hasError = statusTags.includes('error');
  const hasWarning = statusTags.includes('warning');

  if (hasError) {
    return 'ring-red-500 bg-red-50 dark:bg-red-950/40 dark:ring-red-400';
  }
  if (hasWarning) {
    return 'ring-orange-500 bg-orange-50 dark:bg-orange-950/40 dark:ring-orange-400';
  }
  if (hasEnd && !hasError && !hasWarning) {
    return 'ring-green-600 bg-green-50 dark:bg-green-950/40 dark:ring-green-500';
  }

  return 'ring-border bg-muted/40';
}
