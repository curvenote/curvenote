import { ui } from '@curvenote/scms-core';
import type { StatusChangeConfirmation } from './SubmissionVersionTimeline.utils.js';

export function TakeOfflineNotice({ doi }: { doi: string }) {
  return (
    <p className="text-sm">
      This submission&apos;s DOI <span className="font-mono">{doi}</span> is registered with
      Crossref. Taking this version offline breaks it: readers who follow the DOI will see &quot;not
      found&quot;, until another version is published. Please contact Curvenote support if you have
      any questions.
    </p>
  );
}

export function StatusChangeDialog({
  change,
  open,
  onOpenChange,
  onConfirm,
}: {
  change: StatusChangeConfirmation;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
}) {
  const { action, confirmation, breaksDoi } = change;
  return (
    <ui.SimpleDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${action} this version?`}
      footerButtons={[
        { label: 'Cancel', onClick: () => onOpenChange(false), variant: 'outline' },
        {
          label: action,
          onClick: onConfirm,
          variant: breaksDoi ? 'destructive' : 'default',
        },
      ]}
    >
      {breaksDoi ? (
        <TakeOfflineNotice doi={breaksDoi} />
      ) : (
        <p className="text-sm">{confirmation}</p>
      )}
    </ui.SimpleDialog>
  );
}
