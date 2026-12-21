import { formatDate, ui, cn } from '@curvenote/scms-core';
import { TableCell, TableRow } from '@curvenote/design/table';
import { Pencil, Trash2 } from 'lucide-react';
import { STICKY_END_CLASS, STICKY_START_CLASS, SUBMISSION_COUNT_BOX_CLASS } from './TagsTable.js';
import type { TagCatalogRow } from './types.js';

type TagRowProps = {
  tag: TagCatalogRow;
  onEdit: (tag: TagCatalogRow) => void;
  onDelete: (tag: TagCatalogRow) => void;
};

export function TagRow({ tag, onEdit, onDelete }: TagRowProps) {
  const handleEdit = () => {
    onEdit(tag);
  };
  const handleDelete = () => {
    onDelete(tag);
  };

  return (
    <TableRow className="group hover:bg-muted">
      <TableCell className={cn('px-4 py-3', STICKY_START_CLASS)}>
        <ui.Badge variant="secondary" title={tag.name}>
          {tag.label}
        </ui.Badge>
      </TableCell>
      <TableCell className="px-4 py-3 font-mono text-muted-foreground">{tag.name}</TableCell>
      <TableCell className="px-4 py-3 text-muted-foreground">
        {formatDate(tag.date_created)}
      </TableCell>
      <TableCell className="px-4 py-3 text-right tabular-nums text-muted-foreground">
        <span className={SUBMISSION_COUNT_BOX_CLASS}>{tag.submission_count}</span>
      </TableCell>
      <TableCell className={cn('px-4 py-3 min-w-24', STICKY_END_CLASS)}>
        <div className="flex gap-2 justify-end items-center">
          <ui.Button
            variant="ghost"
            size="icon-sm"
            type="button"
            onClick={handleEdit}
            className="text-muted-foreground hover:text-foreground"
          >
            <Pencil className="w-4 h-4" />
            <span className="sr-only">Edit {tag.label}</span>
          </ui.Button>
          <ui.Button
            variant="ghost"
            size="icon-sm"
            type="button"
            onClick={handleDelete}
            className="text-muted-foreground hover:text-destructive focus-visible:text-destructive"
          >
            <Trash2 className="w-4 h-4" />
            <span className="sr-only">Delete {tag.label}</span>
          </ui.Button>
        </div>
      </TableCell>
    </TableRow>
  );
}
