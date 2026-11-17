import type { ReactNode } from 'react';
import { FileText, Image, Table, Video, type LucideIcon } from 'lucide-react';
import * as ui from '../../components/ui/index.js';
import { formatBytes } from '../../components/upload/WorkFileCard.js';
import { cn } from '../../utils/index.js';
import { fileKind, type FileKind, type FilesRow } from '../files.js';
import { LEAVE_OUT_SLOT } from '../schema.js';

export type SlotOption = { slot: string; label: string };

export const FILE_ICONS: Record<FileKind, LucideIcon> = {
  file: FileText,
  image: Image,
  video: Video,
  table: Table,
};

function fileDetail(row: FilesRow, leftOut: boolean): string | undefined {
  if (leftOut) {
    return 'Not part of the submission';
  }
  if (row.size) {
    return formatBytes(row.size);
  }
  return undefined;
}

const COLUMNS = 'sm:grid sm:grid-cols-[minmax(0,1fr)_13rem_12rem] sm:gap-4 sm:items-center';

type FileNameProps = { row: FilesRow; leftOut: boolean };

function FileName({ row, leftOut }: FileNameProps) {
  const Icon = FILE_ICONS[fileKind(row.type)];
  const detail = fileDetail(row, leftOut);
  return (
    <div className={cn('flex gap-3 items-start min-w-0', leftOut && 'text-muted-foreground')}>
      <Icon className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <p className="text-sm font-medium break-all">{row.name}</p>
        {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
      </div>
    </div>
  );
}

type FilesTableRowProps = {
  row: FilesRow;
  options: SlotOption[];
  error: string | undefined;
  onChange: (row: FilesRow) => void;
};

function FilesTableRow({ row, options, error, onChange }: FilesTableRowProps) {
  const leftOut = row.slot === LEAVE_OUT_SLOT;
  return (
    <li className={cn('flex flex-col gap-2 px-4 py-3', COLUMNS)}>
      <input type="hidden" name="path" value={row.path} />
      <input type="hidden" name="slot" value={row.slot ?? ''} />
      <FileName row={row} leftOut={leftOut} />
      <ui.Select value={row.slot ?? ''} onValueChange={(slot) => onChange({ ...row, slot })}>
        <ui.SelectTrigger aria-label={`Slot for ${row.name}`} className="w-full">
          <ui.SelectValue placeholder="Choose a slot" />
        </ui.SelectTrigger>
        <ui.SelectContent>
          {options.map(({ slot, label }) => (
            <ui.SelectItem key={slot} value={slot}>
              {label}
            </ui.SelectItem>
          ))}
        </ui.SelectContent>
      </ui.Select>
      {leftOut ? (
        <input type="hidden" name="label" value="" />
      ) : (
        <div className="flex flex-col gap-1 min-w-0">
          <ui.Input
            name="label"
            aria-label={`Label for ${row.name}`}
            value={row.label}
            onChange={(event) => onChange({ ...row, label: event.target.value })}
          />
          {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
      )}
    </li>
  );
}

type FilesTableProps = {
  rows: FilesRow[];
  options: SlotOption[];
  errors: Map<string, string>;
  onChange: (index: number, row: FilesRow) => void;
  uploadRow?: ReactNode;
};

export function FilesTable({ rows, options, errors, onChange, uploadRow }: FilesTableProps) {
  return (
    <div className="overflow-hidden rounded-md border bg-background">
      <div
        aria-hidden
        className={cn(
          'hidden px-4 py-2 text-xs font-medium tracking-wider uppercase rounded-t-md bg-muted/50 text-muted-foreground',
          COLUMNS,
        )}
      >
        <span>File</span>
        <span>Slot</span>
        <span>Label</span>
      </div>
      <ul className="divide-y sm:border-t">
        {rows.map((row, index) => (
          <FilesTableRow
            key={row.path}
            row={row}
            options={options}
            error={errors.get(row.path)}
            onChange={(changed) => onChange(index, changed)}
          />
        ))}
      </ul>
      {uploadRow && <div className="px-4 py-3 border-t border-dashed">{uploadRow}</div>}
    </div>
  );
}
