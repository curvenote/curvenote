import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { primitives, cn, truncate, SiteMark, siteLogosFromMetadata } from '@curvenote/scms-core';
import type { Workflow } from '@curvenote/scms-core';
import type { SubmissionWithVersionsAndSite } from '../works.$workId/types';

type StatusLabelAndDot = { label: string; dotClass: string };

function getStatusLabelAndDot(
  workflows: Record<string, Workflow>,
  workflowName: string,
  status: string,
): StatusLabelAndDot {
  const workflow = workflows[workflowName];
  const state = workflow?.states?.[status];
  const label = state?.label ?? status;
  const tags = state?.tags ?? [];
  const hasEnd = tags.includes('end');
  const hasError = tags.includes('error');
  const hasWarning = tags.includes('warning');
  let dotClass = 'bg-muted-foreground/50';
  if (hasError) {
    dotClass = 'bg-destructive';
  } else if (hasWarning) {
    dotClass = 'bg-orange-500';
  } else if (hasEnd && !hasError && !hasWarning) {
    dotClass = 'bg-green-500';
  }
  return { label, dotClass };
}

type SubmittedToBarProps = {
  submissions: SubmissionWithVersionsAndSite[];
  workflows: Record<string, Workflow>;
  basePath: string;
  children: ReactNode;
};

export function SubmittedToBar({
  submissions,
  workflows,
  basePath,
  children,
}: SubmittedToBarProps) {
  return (
    <primitives.Card
      lift
      className={cn(
        'p-0 flex flex-wrap rounded-lg border border-border overflow-hidden w-full max-w-full bg-muted/30',
        '[&>*]:border-r [&>*]:border-border [&>*:last-child]:border-r-0',
      )}
      role="group"
    >
      <div className="inline-flex items-center px-4 py-2.5 text-xs font-semibold tracking-wider uppercase text-muted-foreground bg-background shrink-0">
        Submitted to
      </div>
      {submissions.map((sub) => {
        const latest = sub.versions[0];
        if (!latest) {
          return null;
        }
        const linkTarget = `${basePath}/site/${sub.site.name}/submission/${latest.id}`;
        const { label, dotClass } = getStatusLabelAndDot(
          workflows,
          sub.collection.workflow,
          latest.status,
        );
        const siteTitle = sub.site.title ?? sub.site.name;
        return (
          <Link
            key={sub.id}
            to={linkTarget}
            prefetch="intent"
            className={cn(
              'inline-flex gap-2 items-center px-4 py-2.5 text-sm bg-background',
              'no-underline transition-colors text-foreground hover:bg-accent/50',
              'min-w-0 flex-1 sm:flex-initial',
            )}
          >
            <SiteMark
              title={siteTitle}
              {...siteLogosFromMetadata(sub.site.metadata)}
              className="w-6 h-6"
            />
            <span className="font-medium shrink-0" title={siteTitle}>
              {truncate(siteTitle, 14)}
            </span>
            <span className={cn('w-2 h-2 rounded-full shrink-0', dotClass)} aria-hidden />
            <span className="text-muted-foreground shrink-0">{label}</span>
          </Link>
        );
      })}
      {children}
    </primitives.Card>
  );
}
