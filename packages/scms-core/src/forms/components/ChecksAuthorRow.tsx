import { Fragment } from 'react';
import type { ChecksRow } from '../checks.js';
import { checkStatus, rowFindings } from './checksRow.js';
import { StatusIcon } from './StatusIcon.js';

export function authorGroup(authorRows: ChecksRow[]): ChecksRow {
  const failing = authorRows.filter(({ issues }) => issues.length > 0);
  return {
    id: authorRows[0].id,
    label: 'Authors',
    value: '',
    issues: failing.flatMap(({ issues }) => issues),
    optional: failing.every(({ optional }) => optional),
  };
}

type AuthorFindingsProps = {
  authorRows: ChecksRow[];
};

export function AuthorFindings({ authorRows }: AuthorFindingsProps) {
  return (
    <div className="grid flex-1 gap-x-2 gap-y-2 items-start min-w-0 grid-cols-[16px_max-content_minmax(0,1fr)]">
      {authorRows.map((row) => (
        <Fragment key={row.id}>
          <span className="mt-0.5">
            <StatusIcon
              small
              passed={row.issues.length === 0}
              label={checkStatus(row)}
              recommended={row.optional}
            />
          </span>
          <span className="text-muted-foreground">{row.label}</span>
          <div className="flex flex-col gap-1 min-w-0">
            {rowFindings(row).map((finding) => (
              <span key={finding}>{finding}</span>
            ))}
          </div>
        </Fragment>
      ))}
    </div>
  );
}
