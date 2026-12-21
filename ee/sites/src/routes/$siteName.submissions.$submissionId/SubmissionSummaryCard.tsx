import type { ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { personInitials, ui } from '@curvenote/scms-core';
import { getDoiHref, getNamedAuthors } from './SubmissionSummaryCard.utils.js';
import { Avatar, AvatarFallback } from '@curvenote/design/avatar';

export type SubmissionSummaryCardProps = {
  title: string;
  description: string | undefined;
  authors: { name: string }[];
  publishedOn: string | undefined;
  doi: string | undefined;
  actions?: ReactNode;
};

export function SubmissionSummaryCard({
  title,
  description,
  authors,
  publishedOn,
  doi,
  actions,
}: SubmissionSummaryCardProps) {
  const namedAuthors = getNamedAuthors(authors);
  const doiHref = getDoiHref(doi);

  return (
    <ui.Card className="p-8 rounded-md">
      <div className="space-y-5">
        <div className="flex gap-4 justify-between items-start">
          <h3
            title="submission title"
            className="text-2xl font-bold tracking-tight text-foreground"
          >
            {title}
          </h3>
          {actions && <div className="shrink-0">{actions}</div>}
        </div>

        {namedAuthors.length > 0 ? (
          <ul className="flex flex-wrap gap-x-4 gap-y-2">
            {namedAuthors.map((author, index) => {
              const initials = personInitials(author.name);
              return (
                <li key={`${author.name}-${index}`} className="flex gap-2 items-center min-w-0">
                  {initials ? (
                    <Avatar className="w-6 h-6">
                      <AvatarFallback className="text-[10px] font-medium text-muted-foreground">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                  ) : null}
                  <span className="text-sm truncate text-foreground">{author.name}</span>
                </li>
              );
            })}
          </ul>
        ) : null}

        {description ? (
          <div className="space-y-1.5">
            <div className="text-xs font-semibold tracking-wide uppercase text-foreground">
              Description
            </div>
            <p title="submission description" className="text-sm text-muted-foreground">
              {description}
            </p>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-x-2 gap-y-1 items-baseline text-sm">
          {doi && doiHref && (
            <>
              <span className="text-xs text-muted-foreground">DOI</span>
              <a
                href={doiHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs inline-flex gap-1 items-center font-mono text-muted-foreground hover:text-foreground hover:underline"
              >
                {doi}
                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden />
              </a>
            </>
          )}
          {publishedOn && (
            <div className="ml-auto text-xs text-muted-foreground">{publishedOn}</div>
          )}
        </div>
      </div>
    </ui.Card>
  );
}
