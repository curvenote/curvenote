import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { missingChecks, type ChecksRow } from '../checks.js';

function labelsOf(rows: ChecksRow[]): string {
  return rows.map(({ label }) => label).join(', ');
}

type MissingLineProps = {
  missing: ChecksRow[];
  fixHref: string;
};

function MissingLine({ missing, fixHref }: MissingLineProps) {
  if (missing.length === 0) {
    return <p>Nothing missing from your paper.</p>;
  }
  return (
    <p>
      {missing.length} missing from your paper: {labelsOf(missing)}{' '}
      <Link to={fixHref} className="text-primary hover:underline">
        Fix in Checks
      </Link>
    </p>
  );
}

type ChecksDigestProps = {
  rows: ChecksRow[];
  integrity: ReactNode;
  fixHref: string;
};

export function ChecksDigest({ rows, integrity, fixHref }: ChecksDigestProps) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <MissingLine missing={missingChecks(rows)} fixHref={fixHref} />
      {integrity}
    </div>
  );
}
