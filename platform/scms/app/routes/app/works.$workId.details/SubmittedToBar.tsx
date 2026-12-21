import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ui, cn, truncate, SiteMark, siteLogosFromMetadata } from '@curvenote/scms-core';
import type { Workflow } from '@curvenote/scms-core';
import type { SubmissionWithVersionsAndSite } from '../works.$workId/types';

function workflowState(workflows: Record<string, Workflow>, workflowName: string, status: string) {
  const state = workflows[workflowName]?.states?.[status];
  return { label: state?.label ?? status, tags: state?.tags ?? [] };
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
    <ui.Card
      className={cn(
        'p-0 gap-0 ring-0 flex flex-row flex-wrap rounded-lg border border-border overflow-hidden w-full max-w-full bg-muted/30',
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
        const { label, tags } = workflowState(workflows, sub.collection.workflow, latest.status);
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
            <ui.SubmissionStatusBadge
              status={latest.status}
              tags={tags}
              label={label}
              className="shrink-0"
            />
          </Link>
        );
      })}
      {children}
    </ui.Card>
  );
}
