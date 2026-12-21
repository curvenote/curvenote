import { FileText, Image, Table, Trash2, Video, type LucideIcon } from 'lucide-react';
import * as ui from '../../components/ui/index.js';
import { formatBytes } from '../../components/upload/WorkFileCard.js';
import { cn } from '../../utils/index.js';
import { fileKind, type FileKind, type FilesRow } from '../files.js';
import type { CanTake } from '../filesDrop.js';
import { LEAVE_OUT_SLOT } from '../schema.js';
import { Input } from '@curvenote/design/input';

export type SlotOption = { slot: string; label: string };

export const FILE_ICONS: Record<FileKind, LucideIcon> = {
  file: FileText,
  image: Image,
  video: Video,
  table: Table,
};

function fileDetail(row: FilesRow, leftOut: boolean): string | undefined {
  if (leftOut) {
    return 'Not sent with the submission';
  }
  if (row.size) {
    return formatBytes(row.size);
  }
  return undefined;
}

function columns(labels: boolean): string {
  if (labels) {
    return 'sm:grid sm:grid-cols-[minmax(0,1fr)_13rem_12rem] sm:gap-4 sm:items-center';
  }
  return 'sm:grid sm:grid-cols-[minmax(0,1fr)_13rem] sm:gap-4 sm:items-center';
}

type RemoveButtonProps = { row: FilesRow; onRemove: (row: FilesRow) => void };

function RemoveButton({ row, onRemove }: RemoveButtonProps) {
  return (
    <ui.Button
      type="button"
      variant="ghost"
      size="sm"
      className="group/remove"
      aria-label={`Remove ${row.name}`}
      onClick={() => onRemove(row)}
    >
      <Trash2
        className="w-4 h-4 transition-colors group-hover/remove:text-destructive group-focus-visible/remove:text-destructive"
        aria-hidden
      />
    </ui.Button>
  );
}

type FileNameProps = {
  row: FilesRow;
  leftOut: boolean;
  added: boolean;
  onRemove?: (row: FilesRow) => void;
};

function FileName({ row, leftOut, added, onRemove }: FileNameProps) {
  const Icon = FILE_ICONS[fileKind(row.type)];
  const detail = fileDetail(row, leftOut);
  return (
    <div className={cn('flex gap-3 items-start min-w-0', leftOut && 'opacity-50')}>
      <Icon className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <p className="text-sm font-medium break-all">
          {row.name}
          {added && (
            <ui.Badge variant="blue" className="ml-2 align-middle">
              NEW
            </ui.Badge>
          )}
        </p>
        {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
      </div>
      {added && onRemove && (
        <div className="ml-auto">
          <RemoveButton row={row} onRemove={onRemove} />
        </div>
      )}
    </div>
  );
}

type FilesTableRowProps = {
  row: FilesRow;
  options: SlotOption[];
  error: string | undefined;
  labels: boolean;
  canTake: CanTake;
  added: boolean;
  onChange: (row: FilesRow) => void;
  onRemove?: (row: FilesRow) => void;
};

type UploadingRowProps = { row: FilesRow; percent: number; options: SlotOption[]; labels: boolean };

function UploadingRow({ row, percent, options, labels }: UploadingRowProps) {
  const Icon = FILE_ICONS[fileKind(row.type)];
  const slot = options.find((option) => option.slot === row.slot)?.label;
  return (
    <li className={cn('flex flex-col gap-2 px-4 py-3', columns(labels))}>
      <div className="flex gap-3 items-start min-w-0">
        <Icon className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="flex flex-col flex-1 gap-1 min-w-0">
          <p className="text-sm font-medium break-all">{row.name}</p>
          <p className="text-xs text-muted-foreground">Uploading {percent}%</p>
          <div className="w-full h-1 rounded-full bg-muted">
            <div className="h-1 rounded-full bg-primary" style={{ width: `${percent}%` }} />
          </div>
        </div>
      </div>
      <ui.Select value={row.slot ?? ''} disabled>
        <ui.SelectTrigger aria-label={`Slot for ${row.name}`} className="w-full">
          <ui.SelectValue placeholder={slot ?? 'Choose a slot'}>{slot}</ui.SelectValue>
        </ui.SelectTrigger>
        <ui.SelectContent />
      </ui.Select>
      {labels && <Input aria-label={`Label for ${row.name}`} value={row.label} disabled readOnly />}
    </li>
  );
}

type LabelFieldProps = {
  row: FilesRow;
  error: string | undefined;
  onChange: (row: FilesRow) => void;
};

function LabelField({ row, error, onChange }: LabelFieldProps) {
  return (
    <div className="flex flex-col gap-1 min-w-0">
      <Input
        name="label"
        aria-label={`Label for ${row.name}`}
        value={row.label}
        onChange={(event) => onChange({ ...row, label: event.target.value })}
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

function FilesTableRow({
  row,
  options,
  error,
  labels,
  canTake,
  added,
  onChange,
  onRemove,
}: FilesTableRowProps) {
  const leftOut = row.slot === LEAVE_OUT_SLOT;
  const shown = labels && !leftOut;
  return (
    <li className={cn('flex flex-col gap-2 px-4 py-3', columns(labels), leftOut && 'bg-muted/50')}>
      <input type="hidden" name="path" value={row.path} />
      <input type="hidden" name="slot" value={row.slot ?? ''} />
      <FileName row={row} leftOut={leftOut} added={added} onRemove={onRemove} />
      <ui.Select value={row.slot ?? ''} onValueChange={(slot) => onChange({ ...row, slot })}>
        <ui.SelectTrigger aria-label={`Slot for ${row.name}`} className="w-full">
          <ui.SelectValue placeholder="Choose a slot" />
        </ui.SelectTrigger>
        <ui.SelectContent>
          {options.map(({ slot, label }) => (
            <ui.SelectItem key={slot} value={slot} disabled={!canTake(row, slot)}>
              {label}
            </ui.SelectItem>
          ))}
        </ui.SelectContent>
      </ui.Select>
      {shown && <LabelField row={row} error={error} onChange={onChange} />}
      {!shown && <input type="hidden" name="label" value={leftOut ? '' : row.label} />}
    </li>
  );
}

type FilesTableProps = {
  rows: FilesRow[];
  options: SlotOption[];
  errors: Map<string, string>;
  labels: boolean;
  uploading: Map<string, number>;
  canTake: CanTake;
  added: ReadonlySet<string>;
  onChange: (row: FilesRow) => void;
  onRemove?: (row: FilesRow) => void;
};

export function FilesTable({
  rows,
  options,
  errors,
  labels,
  uploading,
  canTake,
  added,
  onChange,
  onRemove,
}: FilesTableProps) {
  return (
    <div className="overflow-hidden rounded-md border bg-background">
      <div
        aria-hidden
        className={cn(
          'hidden px-4 py-2 text-xs font-medium tracking-wider uppercase rounded-t-md bg-muted/50 text-muted-foreground',
          columns(labels),
        )}
      >
        <span>File</span>
        <span>Slot</span>
        {labels && <span>Label</span>}
      </div>
      <ul className="divide-y sm:border-t">
        {rows.map((row) => {
          const percent = uploading.get(row.path);
          if (percent !== undefined) {
            return (
              <UploadingRow
                key={row.path}
                row={row}
                percent={percent}
                options={options}
                labels={labels}
              />
            );
          }
          return (
            <FilesTableRow
              key={row.path}
              row={row}
              options={options}
              error={errors.get(row.path)}
              labels={labels}
              canTake={canTake}
              added={added.has(row.path)}
              onChange={onChange}
              onRemove={onRemove}
            />
          );
        })}
      </ul>
    </div>
  );
}
