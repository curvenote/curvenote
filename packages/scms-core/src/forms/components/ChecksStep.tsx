import type { ReactNode } from 'react';
import * as ui from '../../components/ui/index.js';
import { cn } from '../../utils/index.js';
import type { ChecksRow } from '../checks.js';
import type { ChecksEditing } from '../checksEditing.js';
import { ChecksFieldInput } from './ChecksFieldInput.js';
import { ChecksSummary } from './ChecksSummary.js';
import { StatusIcon } from './StatusIcon.js';

const AUTHOR_ROWS = new Set([
  'authors-exist',
  'authors-have-affiliations',
  'authors-corresponding',
]);

const ROW_COLUMNS = 'sm:grid sm:grid-cols-[14rem_minmax(0,1fr)] sm:gap-x-4 sm:items-start';

type ChecksGroupProps = {
  title: string;
  missing?: boolean;
  children: ReactNode;
};

export function ChecksGroup({ title, missing, children }: ChecksGroupProps) {
  return (
    <section className={cn(missing && 'bg-amber-50/60 dark:bg-amber-950/20')}>
      <h3
        className={cn(
          'px-4 py-2 text-xs font-medium tracking-wider uppercase border-b bg-muted/50 text-muted-foreground',
          missing && 'bg-amber-100/70 text-amber-900 dark:bg-amber-950/50 dark:text-amber-200',
        )}
      >
        {title}
      </h3>
      {children}
    </section>
  );
}

function checkStatus(passed: boolean): string {
  if (passed) {
    return 'Passed';
  }
  return 'Missing';
}

type ChecksRowItemProps = {
  row: ChecksRow;
  editing?: ChecksEditing;
  children?: ReactNode;
};

function ChecksRowItem({ row, editing, children }: ChecksRowItemProps) {
  const helps = [...new Set(row.issues.flatMap(({ help }) => (help ? [help] : [])))];
  const passed = row.issues.length === 0;
  return (
    <li className={cn('flex flex-col gap-2 px-4 py-3 text-sm', ROW_COLUMNS)}>
      <div className="flex gap-3 items-center">
        <StatusIcon passed={passed} label={checkStatus(passed)} />
        <span>{row.label}</span>
      </div>
      <div className="flex flex-col gap-1 min-w-0">
        {row.value && <span>{row.value}</span>}
        {row.issues.map(({ message }) => (
          <span key={message}>{message}</span>
        ))}
        {editing && !passed && <ChecksFieldInput rowId={row.id} editing={editing} />}
        {helps.map((help) => (
          <span key={help} className="text-xs text-muted-foreground">
            {help}
          </span>
        ))}
        {children}
      </div>
    </li>
  );
}

type ChecksRowListProps = {
  rows: ChecksRow[];
  editing?: ChecksEditing;
  authorEditor: ReactNode;
  editorRow?: ChecksRow;
};

function ChecksRowList({ rows, editing, authorEditor, editorRow }: ChecksRowListProps) {
  return (
    <ul className="divide-y">
      {rows.map((row) => (
        <ChecksRowItem key={row.id} row={row} editing={editing}>
          {editing && row === editorRow && authorEditor}
        </ChecksRowItem>
      ))}
    </ul>
  );
}

function authorEditorRow(rows: ChecksRow[], missingRows: ChecksRow[]): ChecksRow | undefined {
  const lastMissing = missingRows.filter(({ id }) => AUTHOR_ROWS.has(id)).pop();
  if (lastMissing) {
    return lastMissing;
  }
  return rows.filter(({ id }) => AUTHOR_ROWS.has(id)).pop();
}

const TABLE = 'overflow-hidden rounded-md border divide-y empty:hidden';

type ChecksStepProps = {
  rows: ChecksRow[];
  integrity: ReactNode;
  editing?: ChecksEditing;
  authorEditor?: ReactNode;
  folded?: boolean;
};

export function ChecksStep({ rows, integrity, editing, authorEditor, folded }: ChecksStepProps) {
  const missingRows = rows.filter(({ issues }) => issues.length > 0);
  const passedRows = rows.filter(({ issues }) => issues.length === 0);
  const list = { editing, authorEditor, editorRow: authorEditorRow(rows, missingRows) };
  const passedGroup = passedRows.length > 0 && (
    <ChecksGroup title="From your work">
      <ChecksRowList rows={passedRows} {...list} />
    </ChecksGroup>
  );
  if (folded && missingRows.length === 0 && passedRows.length > 0) {
    return (
      <div className="flex flex-col gap-4">
        <ChecksSummary count={passedRows.length}>
          <div className={TABLE}>{passedGroup}</div>
        </ChecksSummary>
        <div className={TABLE}>{integrity}</div>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {editing && (
        <p className="text-sm text-muted-foreground">
          These come from your work. Anything you fill in here is saved to your work too.
        </p>
      )}
      <div className={TABLE}>
        {missingRows.length > 0 && (
          <ChecksGroup title="Missing from your paper" missing>
            <ChecksRowList rows={missingRows} {...list} />
            {editing && (
              <div className={cn('px-4 pb-3', ROW_COLUMNS)}>
                <div className="sm:col-start-2">
                  <ui.Button type="submit" name="intent" value="save" variant="outline" size="sm">
                    Save
                  </ui.Button>
                </div>
              </div>
            )}
          </ChecksGroup>
        )}
        {passedGroup}
        {integrity}
      </div>
    </div>
  );
}
