import { ui } from '@curvenote/scms-core';

type LeaveDraftDialogProps = {
  stepTitle: string;
  error: string | undefined;
  onStay: () => void;
  onLeave: () => void;
};

export function LeaveDraftDialog({ stepTitle, error, onStay, onLeave }: LeaveDraftDialogProps) {
  return (
    <ui.SimpleDialog
      open={!!error}
      onOpenChange={(open) => {
        if (!open) {
          onStay();
        }
      }}
      title={`Leave ${stepTitle} without saving?`}
      description={error}
      footer={
        <>
          <ui.Button variant="outline" onClick={onLeave}>
            Leave without saving
          </ui.Button>
          <ui.Button onClick={onStay}>Stay</ui.Button>
        </>
      }
    >
      <p className="text-sm text-muted-foreground">
        Stay to fix it, or leave and lose your changes on this step.
      </p>
    </ui.SimpleDialog>
  );
}
