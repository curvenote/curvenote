import { useState, type ReactNode } from 'react';
import { ui } from '@curvenote/scms-core';
import type { AttributeChangeOption } from './AttributeChangeDialog.utils.js';
import { AttributeChangeOptions } from './AttributeChangeOptions.js';

type AttributeChangeDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  calloutType: 'warning' | 'info';
  calloutMessage: ReactNode;
  options: AttributeChangeOption[];
  currentId: string;
  confirmLabel: string;
  isSubmitting: boolean;
  error?: string;
  onConfirm: (option: AttributeChangeOption) => void;
};

type AttributeChangeDialogBodyProps = Omit<AttributeChangeDialogProps, 'open' | 'onOpenChange'>;

function AttributeChangeDialogBody({
  title,
  calloutType,
  calloutMessage,
  options,
  currentId,
  confirmLabel,
  isSubmitting,
  error,
  onConfirm,
}: AttributeChangeDialogBodyProps) {
  const [selectedId, setSelectedId] = useState(currentId);
  const hasChange = selectedId !== currentId;
  const submittingLabel = confirmLabel.replace(/^Change /, 'Changing ');

  const selectedOption = options.find((option) => option.id === selectedId);
  const buttonLabel = hasChange ? (selectedOption?.confirmLabel ?? confirmLabel) : confirmLabel;

  const handleConfirm = () => {
    if (!hasChange || !selectedOption) {
      return;
    }
    onConfirm(selectedOption);
  };

  return (
    <>
      <ui.DialogHeader>
        <ui.DialogTitle>{title}</ui.DialogTitle>
        {calloutType === 'info' && <ui.DialogDescription>{calloutMessage}</ui.DialogDescription>}
      </ui.DialogHeader>
      <div className="space-y-4">
        {calloutType === 'warning' && (
          <ui.SimpleAlert type="warning" message={calloutMessage} size="compact" />
        )}
        {error ? <ui.SimpleAlert type="error" message={error} size="compact" /> : null}
        <AttributeChangeOptions
          options={options}
          currentId={currentId}
          selectedId={selectedId}
          onSelect={setSelectedId}
          disabled={isSubmitting}
        />
      </div>
      <ui.DialogFooter>
        <ui.DialogClose asChild>
          <ui.Button variant="outline" disabled={isSubmitting}>
            Cancel
          </ui.Button>
        </ui.DialogClose>
        <ui.Button onClick={handleConfirm} disabled={!hasChange || isSubmitting}>
          {isSubmitting ? submittingLabel : buttonLabel}
        </ui.Button>
      </ui.DialogFooter>
    </>
  );
}

export function AttributeChangeDialog({
  open,
  onOpenChange,
  ...bodyProps
}: AttributeChangeDialogProps) {
  return (
    <ui.Dialog open={open} onOpenChange={onOpenChange}>
      <ui.DialogContent>{open && <AttributeChangeDialogBody {...bodyProps} />}</ui.DialogContent>
    </ui.Dialog>
  );
}
