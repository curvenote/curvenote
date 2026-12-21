import type { ReactNode } from 'react';
import { Info } from 'lucide-react';
import { cn } from '../../utils/index.js';
import type { ChecksRow } from '../checks.js';
import type { ChecksEditing } from '../checksEditing.js';
import { ChecksRows } from './ChecksRows.js';
import { checkStatus, ROW_COLUMNS, rowHelps } from './checksRow.js';
import { RecommendedTag } from './RecommendedTag.js';
import { StatusIcon } from './StatusIcon.js';

type ChecksGroupProps = {
  title: string;
  description?: ReactNode;
  children: ReactNode;
};

export function ChecksGroup({ title, description, children }: ChecksGroupProps) {
  return (
    <section>
      <h3 className="px-4 py-2 text-xs font-medium tracking-wider uppercase border-b bg-muted/50 text-muted-foreground">
        {title}
      </h3>
      {description && (
        <p className="flex gap-2 items-start px-4 pt-3 text-sm text-muted-foreground">
          <Info className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
          <span>{description}</span>
        </p>
      )}
      {children}
    </section>
  );
}

type ChecksRowItemProps = {
  row: ChecksRow;
};

function ChecksRowItem({ row }: ChecksRowItemProps) {
  const passed = row.issues.length === 0;
  return (
    <li className={cn('flex flex-col gap-2 px-4 py-3 text-sm', ROW_COLUMNS)}>
      <div className="flex gap-3 items-center">
        <StatusIcon passed={passed} label={checkStatus(row)} recommended={row.optional} />
        <span>{row.label}</span>
        <RecommendedTag row={row} />
      </div>
      <div className="flex flex-col gap-1 min-w-0">
        {row.value && <span>{row.value}</span>}
        {row.issues.map(({ message }) => (
          <span key={message}>{message}</span>
        ))}
        {rowHelps(row).map((help) => (
          <span key={help} className="text-xs text-muted-foreground">
            {help}
          </span>
        ))}
      </div>
    </li>
  );
}

type ChecksListProps = {
  rows: ChecksRow[];
  editing?: ChecksEditing;
  authorEditor: ReactNode;
};

function ChecksList({ rows, editing, authorEditor }: ChecksListProps) {
  if (rows.length === 0) {
    return null;
  }
  if (editing) {
    return <ChecksRows rows={rows} editing={editing} authorEditor={authorEditor} />;
  }
  return (
    <ul className="divide-y">
      {rows.map((row) => (
        <ChecksRowItem key={row.id} row={row} />
      ))}
    </ul>
  );
}

const TABLE = 'overflow-hidden rounded-md border divide-y empty:hidden bg-background';

type ChecksStepProps = {
  rows: ChecksRow[];
  integrity: ReactNode;
  editing?: ChecksEditing;
  authorEditor?: ReactNode;
};

export function ChecksStep({ rows, integrity, editing, authorEditor }: ChecksStepProps) {
  return (
    <div className="flex flex-col gap-4">
      {editing && (
        <p className="text-sm text-muted-foreground">
          These come from your work. Anything you fill in here is saved to your work too.
        </p>
      )}
      <div className={TABLE}>
        <ChecksList rows={rows} editing={editing} authorEditor={authorEditor} />
        {integrity}
      </div>
    </div>
  );
}
