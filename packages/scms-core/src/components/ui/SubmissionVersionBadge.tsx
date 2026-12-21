import React from 'react';
import { Link } from 'react-router';
import { StatusBadge, submissionStatusLook } from './StatusBadge.js';
import type { Workflow } from '../../workflow/types.js';
import { cn } from '../../utils/cn.js';

type SubmissionVersion = {
  id: string;
  status: string;
  submission: {
    id: string;
    collection: {
      workflow: string;
    };
    site: {
      name: string;
      title?: string;
      metadata?: any;
    };
  };
};

type SubmissionVersionBadgeProps = {
  submissionVersion: SubmissionVersion;
  workflows: Record<string, Workflow>;
  basePath: string;
  workVersionId: string;
  showSite?: boolean;
  showLink?: boolean;
  /** @deprecated Every badge takes its status's color; kept so callers still compile. */
  variant?: 'outline' | 'default';
  className?: string;
};

export function SubmissionVersionBadge({
  submissionVersion: sv,
  workflows,
  basePath,
  workVersionId,
  showSite = false,
  showLink = false,
  className,
}: SubmissionVersionBadgeProps) {
  // If showSite is true, showLink should also be true
  // Otherwise, use the explicit showLink value or default to true
  const shouldShowLink = showSite ? true : (showLink ?? true);
  const workflow = workflows[sv.submission.collection.workflow];
  const state = workflow?.states[sv.status];
  const statusLabel = state?.label ?? sv.status;
  const site = sv.submission.site;

  const badgeContent = (
    <>
      <span>{statusLabel}</span>
      {showSite && <span>@</span>}
      {showSite &&
        site?.metadata &&
        typeof site.metadata === 'object' &&
        'logo' in site.metadata && (
          <img
            src={site.metadata.logo as string}
            alt={site.title}
            className="object-contain w-4 h-4"
          />
        )}
      {showSite && <span>{site?.title || site?.name}</span>}
    </>
  );

  const look = submissionStatusLook(sv.status, state?.tags);

  return (
    <StatusBadge
      look={look}
      key={`badge-${workVersionId}-${sv.id}`}
      className={cn('transition-colors', className, { 'cursor-pointer': shouldShowLink })}
      asChild={shouldShowLink}
    >
      {shouldShowLink ? (
        <Link
          key={`link-${workVersionId}-${sv.id}`}
          to={`${basePath}/site/${sv.submission.site.name}/submission/${sv.id}`}
          aria-label={`View submission for ${sv.submission.site.title || sv.submission.site.name}`}
          tabIndex={0}
        >
          {badgeContent}
        </Link>
      ) : (
        badgeContent
      )}
    </StatusBadge>
  );
}
