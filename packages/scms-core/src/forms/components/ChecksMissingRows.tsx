import { useState, type ReactNode } from 'react';
import * as ui from '../../components/ui/index.js';
import { cn } from '../../utils/index.js';
import type { ChecksRow } from '../checks.js';
import type { ChecksEditing } from '../checksEditing.js';
import { ChecksFieldInput } from './ChecksFieldInput.js';
import { AUTHOR_ROWS, ROW_COLUMNS, rowHelps } from './checksRow.js';
import { StatusIcon } from './StatusIcon.js';

const ACTIONS: Record<string, string> = {
  'title-exists': 'Add a title',
  'abstract-exists': 'Add abstract',
  'authors-exist': 'Edit authors',
  'authors-have-affiliations': 'Edit authors',
  'authors-corresponding': 'Add an email',
  'authors-corresponding-phone': 'Add a phone number',
  'funding-exists': 'Add funding',
  'license-exists': 'Choose a license',
  'competing-interests-exist': 'Add a statement',
};

type OpenRowProps = {
  row: ChecksRow;
  field: ReactNode;
  authorEditor: ReactNode;
  onClose: () => void;
};

function OpenRow({ row, field, authorEditor, onClose }: OpenRowProps) {
  return (
    <div className="flex flex-col gap-2">
      {AUTHOR_ROWS.has(row.id) && authorEditor}
      {field}
      {rowHelps(row).map((help) => (
        <span key={help} className="text-xs text-muted-foreground">
          {help}
        </span>
      ))}
      <div className="flex gap-2">
        {field && (
          <ui.Button type="submit" name="intent" value="save" size="sm">
            Save
          </ui.Button>
        )}
        <ui.Button type="button" variant="ghost" size="sm" onClick={onClose}>
          Cancel
        </ui.Button>
      </div>
    </div>
  );
}

type MissingRowProps = {
  row: ChecksRow;
  action?: string;
  open: boolean;
  onOpen: () => void;
  children: ReactNode;
};

function MissingRow({ row, action, open, onOpen, children }: MissingRowProps) {
  return (
    <li className={cn('flex flex-col gap-2 px-4 py-3 text-sm', ROW_COLUMNS)}>
      <div className="flex gap-3 items-center">
        <StatusIcon passed={false} label="Missing" />
        <span>{row.label}</span>
      </div>
      <div className="flex flex-col gap-2 min-w-0">
        <div className="flex flex-wrap gap-x-4 gap-y-1 justify-between items-center">
          <div className="flex flex-col gap-1">
            {row.issues.map(({ message }) => (
              <span key={message}>{message}</span>
            ))}
          </div>
          {action && !open && (
            <ui.Button type="button" variant="outline" size="sm" onClick={onOpen}>
              {action}
            </ui.Button>
          )}
        </div>
        {open && children}
      </div>
    </li>
  );
}

function rowAction(row: ChecksRow, field: ReactNode, openId?: string): string | undefined {
  if (openId !== undefined) {
    return undefined;
  }
  if (field === null && !AUTHOR_ROWS.has(row.id)) {
    return undefined;
  }
  return ACTIONS[row.id] ?? `Add ${row.label.toLowerCase()}`;
}

type ChecksMissingRowsProps = {
  rows: ChecksRow[];
  editing: ChecksEditing;
  authorEditor: ReactNode;
};

export function ChecksMissingRows({ rows, editing, authorEditor }: ChecksMissingRowsProps) {
  const [openId, setOpenId] = useState<string>();
  return (
    <ul className="divide-y">
      {rows.map((row) => {
        const field = ChecksFieldInput({ rowId: row.id, editing });
        return (
          <MissingRow
            key={row.id}
            row={row}
            action={rowAction(row, field, openId)}
            open={row.id === openId}
            onOpen={() => setOpenId(row.id)}
          >
            <OpenRow
              row={row}
              field={field}
              authorEditor={authorEditor}
              onClose={() => setOpenId(undefined)}
            />
          </MissingRow>
        );
      })}
    </ul>
  );
}
