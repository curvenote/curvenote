import { Trash2 } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from './dialog.js';

type RemoveImageDialogProps = {
  open: boolean;
  /** "photo", "banner". */
  noun: string;
  /** What happens when it's removed: "Your initials show in its place." */
  removed?: string;
  onCancel: () => void;
  onRemove: () => void;
};

export function RemoveImageDialog({
  open,
  noun,
  removed,
  onCancel,
  onRemove,
}: RemoveImageDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onCancel()}>
      <DialogContent className="max-w-xs">
        <DialogHeader>
          <DialogTitle>Remove the {noun}?</DialogTitle>
        </DialogHeader>
        <p className="px-4 py-3 text-sm text-muted-foreground">
          {removed} You can add one again at any time.
        </p>
        <div className="flex justify-end gap-2 border-t border-border px-4 py-3">
          <button
            type="button"
            autoFocus
            onClick={onCancel}
            className="h-9 border border-border px-3 text-sm hover:bg-muted"
          >
            Keep it
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="inline-flex h-9 items-center gap-1.5 bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800"
          >
            <Trash2 className="size-4" /> Remove
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
