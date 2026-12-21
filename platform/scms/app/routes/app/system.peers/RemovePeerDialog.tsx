import { useRef } from 'react';
import { ui } from '@curvenote/scms-core';
import type { StopCopy } from './stopCopy';

type RemovePeerDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  copy: StopCopy;
  onRemove: () => void;
  onDeactivate?: () => void;
};

export function RemovePeerDialog({
  open,
  onOpenChange,
  copy,
  onRemove,
  onDeactivate,
}: RemovePeerDialogProps) {
  const removeButton = useRef<HTMLButtonElement>(null);
  return (
    <ui.Dialog open={open} onOpenChange={onOpenChange}>
      <ui.DialogContent
        className="sm:max-w-md"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          removeButton.current?.focus();
        }}
      >
        <ui.DialogHeader>
          <ui.DialogTitle>{copy.title}</ui.DialogTitle>
          <ui.DialogDescription>{copy.description}</ui.DialogDescription>
        </ui.DialogHeader>
        <ui.DialogFooter>
          {onDeactivate && (
            <ui.Button variant="outline" size="sm" onClick={onDeactivate}>
              Deactivate instead
            </ui.Button>
          )}
          <ui.Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </ui.Button>
          <ui.Button variant="destructive" size="sm" ref={removeButton} onClick={onRemove}>
            {copy.action}
          </ui.Button>
        </ui.DialogFooter>
      </ui.DialogContent>
    </ui.Dialog>
  );
}
