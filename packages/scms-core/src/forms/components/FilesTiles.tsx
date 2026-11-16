import { fileKind, type FilesRow } from '../files.js';
import { LEAVE_OUT_SLOT } from '../schema.js';
import { cn } from '../../utils/index.js';
import { FILE_ICONS, type SlotOption } from './FilesTable.js';

function tileCaption(option: SlotOption, row: FilesRow): string {
  if (option.slot === LEAVE_OUT_SLOT) {
    return 'Left out';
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
    <li className={cn('flex flex-col gap-2 min-w-0', leftOut && 'text-muted-foreground')}>
      <div
        className={cn(
          'flex justify-center items-center h-20 rounded-md border bg-muted/40',
          leftOut && 'border-dashed bg-transparent',
        )}
      >
        <Icon className="w-6 h-6 text-muted-foreground" aria-hidden />
      </div>
      <div>
        <p className="text-sm font-medium break-all">{row.name}</p>
        <p className="text-xs text-muted-foreground">{tileCaption(option, row)}</p>
      </div>
    </li>
  );
}

type FilesTilesProps = { options: SlotOption[]; rows: FilesRow[] };

export function FilesTiles({ options, rows }: FilesTilesProps) {
  return (
    <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
      {options.flatMap((option) =>
        rows
          .filter((row) => row.slot === option.slot)
          .map((row) => <FileTile key={row.path} row={row} option={option} />),
      )}
    </ul>
  );
}
