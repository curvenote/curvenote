import { fileKind, type FilesRow } from '../files.js';
import { LEAVE_OUT_SLOT } from '../schema.js';
import { cn } from '../../utils/index.js';
import { FILE_ICONS, type SlotOption } from './FilesTable.js';

function tileCaption(option: SlotOption, row: FilesRow): string {
  if (option.slot === LEAVE_OUT_SLOT) {
    return 'Not sent';
  }
  return `${option.label} · ${row.label}`;
}

type FileTileProps = {
  row: FilesRow;
  option: SlotOption;
};

function FileTile({ row, option }: FileTileProps) {
  const Icon = FILE_ICONS[fileKind(row.type)];
  const leftOut = option.slot === LEAVE_OUT_SLOT;
  return (
    <li className={cn('flex gap-3 items-start min-w-0', leftOut && 'text-muted-foreground')}>
      <Icon className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <p className="text-sm font-medium break-all">{row.name}</p>
        <p className="text-xs text-muted-foreground">{tileCaption(option, row)}</p>
      </div>
    </li>
  );
}

type FilesTilesProps = { options: SlotOption[]; rows: FilesRow[] };

export function FilesTiles({ options, rows }: FilesTilesProps) {
  return (
    <ul className="flex flex-col gap-2">
      {options.flatMap((option) =>
        rows
          .filter((row) => row.slot === option.slot)
          .map((row) => <FileTile key={row.path} row={row} option={option} />),
      )}
    </ul>
  );
}
