import { useCallback, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronUp } from 'lucide-react';
import * as ui from '../../components/ui/index.js';
import { cn } from '../../utils/index.js';
import type { ChecksRow } from '../checks.js';
import type { ChecksEditing } from '../checksEditing.js';
import { ChecksFieldInput } from './ChecksFieldInput.js';
import { ChecksRowEditContext } from './checksRowEdit.js';
import { AuthorFindings, authorGroup } from './ChecksAuthorRow.js';
import { AUTHOR_ROWS, checkStatus, ROW_COLUMNS, rowFindings, rowHelps } from './checksRow.js';
import { RecommendedTag } from './RecommendedTag.js';
import { StatusIcon } from './StatusIcon.js';

const ACTIONS: Record<string, string> = {
  'title-exists': 'Add a title',
  'abstract-exists': 'Add abstract',
  'authors-exist': 'Edit authors',
  'authors-have-affiliations': 'Edit authors',
  'authors-have-orcid': 'Edit authors',
  'authors-corresponding': 'Edit authors',
  'authors-corresponding-phone': 'Add a phone number',
  'funding-exists': 'Add funding',
  'license-exists': 'Choose a license',
  'competing-interests-exist': 'Add a statement',
};

type OpenRowProps = {
  row: ChecksRow;
  field: ReactNode;
  authorEditor: ReactNode;
  edited: boolean;
  onCancel: () => void;
};

function submitWithSave(event: KeyboardEvent<HTMLDivElement>, edited: boolean) {
  const { target } = event;
  if (event.key !== 'Enter' || event.defaultPrevented || !(target instanceof HTMLInputElement)) {
    return;
  }
  if (target.type !== 'text') {
    return;
  }
  event.preventDefault();
  if (!edited) {
    return;
  }
  const save = event.currentTarget.querySelector<HTMLButtonElement>('button[value="save"]');
  if (save) {
    target.form?.requestSubmit(save);
  }
}

function OpenRow({ row, field, authorEditor, edited, onCancel }: OpenRowProps) {
  return (
    <div className="flex flex-col gap-2" onKeyDown={(event) => submitWithSave(event, edited)}>
      {AUTHOR_ROWS.has(row.id) && authorEditor}
      {field}
      {rowHelps(row).map((help) => (
        <span key={help} className="text-xs text-muted-foreground">
          {help}
        </span>
      ))}
      {edited && (
        <div className="flex gap-2 justify-end items-center">
          <span className="text-xs text-muted-foreground">Unsaved changes</span>
          <ui.Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </ui.Button>
          <ui.Button type="submit" name="intent" value="save" size="sm">
            Save
          </ui.Button>
        </div>
      )}
    </div>
  );
}

type EditableRowProps = {
  row: ChecksRow;
  action?: string;
  open: boolean;
  onToggle: () => void;
  findings?: ReactNode;
  children: ReactNode;
};

function EditableRow({ row, action, open, onToggle, findings, children }: EditableRowProps) {
  const passed = row.issues.length === 0;
  return (
    <li className={cn('flex flex-col gap-2 px-4 py-3 text-sm', ROW_COLUMNS)}>
      <div className={cn('flex gap-3 items-center', action && 'sm:py-1.5')}>
        <StatusIcon passed={passed} label={checkStatus(row)} recommended={row.optional} />
        <span>{row.label}</span>
        {!findings && <RecommendedTag row={row} />}
      </div>
      <div className="flex flex-col gap-2 min-w-0">
        <div
          className={cn(
            'flex gap-x-4 justify-between items-start',
            action && '[&>:first-child]:py-1.5',
          )}
        >
          {findings ?? (
            <div className="flex flex-col flex-1 gap-1 min-w-0">
              {rowFindings(row).map((finding) => (
                <span key={finding}>{finding}</span>
              ))}
            </div>
          )}
          {action && open && (
            <ui.Button
              type="button"
              variant="ghost"
              size="sm"
              className="shrink-0"
              onClick={onToggle}
            >
              <ChevronUp aria-hidden />
              Close
            </ui.Button>
          )}
          {action && !open && (
            <ui.Button
              type="button"
              variant="ghost"
              size="sm"
              className="shrink-0"
              onClick={onToggle}
            >
              {action}
            </ui.Button>
          )}
        </div>
        {open && children}
      </div>
    </li>
  );
}

function rowAction(row: ChecksRow, field: ReactNode): string | undefined {
  if (row.issues.length === 0) {
    if (row.id === 'funding-exists') {
      return undefined;
    }
    if (AUTHOR_ROWS.has(row.id)) {
      return ACTIONS[row.id];
    }
    if (field !== null) {
      return 'Edit';
    }
    return undefined;
  }
  if (field === null && !AUTHOR_ROWS.has(row.id)) {
    return undefined;
  }
  return ACTIONS[row.id] ?? `Add ${row.label.toLowerCase()}`;
}

function authorFindings(row: ChecksRow, authorRows: ChecksRow[]): ReactNode {
  if (AUTHOR_ROWS.has(row.id)) {
    return <AuthorFindings authorRows={authorRows} />;
  }
  return undefined;
}

type ChecksRowsProps = {
  rows: ChecksRow[];
  editing: ChecksEditing;
  authorEditor: ReactNode;
};

type Pending = { next: string | undefined };

export function ChecksRows({ rows, editing, authorEditor }: ChecksRowsProps) {
  const [openId, setOpenId] = useState<string>();
  const [edited, setEdited] = useState(false);
  const [resets, setResets] = useState(0);
  const [pending, setPending] = useState<Pending>();
  const markEdited = useCallback(() => setEdited(true), []);
  const authorRows = rows.filter(({ id }) => AUTHOR_ROWS.has(id));
  const shown = rows.flatMap((row) => {
    if (!AUTHOR_ROWS.has(row.id)) {
      return [row];
    }
    if (row.id === authorRows[0].id) {
      return [authorGroup(authorRows)];
    }
    return [];
  });
  const openRow = shown.find(({ id }) => id === openId);

  function moveTo(next: string | undefined) {
    setOpenId(next);
    setEdited(false);
    setResets(0);
    setPending(undefined);
  }

  function toggle(id: string) {
    let next: string | undefined = id;
    if (id === openId) {
      next = undefined;
    }
    if (edited) {
      setPending({ next });
      return;
    }
    moveTo(next);
  }

  return (
    <>
      <ul className="divide-y">
        {shown.map((row) => {
          const open = row.id === openId;
          const field = ChecksFieldInput({
            rowId: row.id,
            editing,
            edited: open && edited,
            onEdit: markEdited,
          });
          return (
            <EditableRow
              key={row.id}
              row={row}
              action={rowAction(row, field)}
              open={open}
              onToggle={() => toggle(row.id)}
              findings={authorFindings(row, authorRows)}
            >
              <ChecksRowEditContext.Provider value={markEdited}>
                <OpenRow
                  key={resets}
                  row={row}
                  field={field}
                  authorEditor={authorEditor}
                  edited={edited}
                  onCancel={() => {
                    setEdited(false);
                    setResets(resets + 1);
                  }}
                />
              </ChecksRowEditContext.Provider>
            </EditableRow>
          );
        })}
      </ul>
      <ui.SimpleDialog
        open={pending !== undefined}
        onOpenChange={(next) => {
          if (!next) {
            setPending(undefined);
          }
        }}
        title={`Discard your changes to ${openRow?.label}?`}
        footerButtons={[
          { label: 'Keep editing', variant: 'outline', onClick: () => setPending(undefined) },
          { label: 'Discard', variant: 'destructive', onClick: () => moveTo(pending?.next) },
        ]}
      />
    </>
  );
}
