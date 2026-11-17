import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { missingChecks, passedChecks, type ChecksRow } from '../checks.js';

function labelsOf(rows: ChecksRow[]): string {
  return rows.map(({ label }) => label).join(', ');
}

type ChecksDigestProps = {
  rows: ChecksRow[];
  integrity: ReactNode;
  fixHref: string;
};

export function ChecksDigest({ rows, integrity, fixHref }: ChecksDigestProps) {
  const missing = missingChecks(rows);
  const found = passedChecks(rows);
  return (
    <div className="flex flex-col gap-2 text-sm">
      {missing.length > 0 && (
        <p>
          {missing.length} missing from your paper: {labelsOf(missing)}{' '}
          <Link to={fixHref} className="text-primary hover:underline">
            Fix in Checks
          </Link>
        </p>
      )}
      {found.length > 0 && (
        <p className="text-muted-foreground">
          {found.length} found in your work: {labelsOf(found)}
        </p>
      )}
      {integrity}
    </div>
  );
}
