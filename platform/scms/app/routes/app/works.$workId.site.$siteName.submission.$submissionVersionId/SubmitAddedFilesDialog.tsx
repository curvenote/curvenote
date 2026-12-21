import { plural, ui } from '@curvenote/scms-core';
import { Spinner } from '@curvenote/design/spinner';

type SubmitAddedFilesDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  siteTitle: string;
  workTitle: string;
  addedCount: number;
  formId: string;
  busy: boolean;
};

export function SubmitAddedFilesDialog({
  open,
  onOpenChange,
  siteTitle,
  workTitle,
  addedCount,
  formId,
  busy,
}: SubmitAddedFilesDialogProps) {
  return (
    <ui.SimpleDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Submit to ${siteTitle}?`}
      description={`You added ${plural('%s file(s)', addedCount)}. When you submit, a new version of ${workTitle} is saved.`}
      footer={
        <>
          <ui.Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </ui.Button>
          <ui.Button type="submit" form={formId} name="intent" value="submit" disabled={busy}>
            {busy && <Spinner data-icon="inline-start" />}
            Submit to {siteTitle}
          </ui.Button>
        </>
      }
    />
  );
}
