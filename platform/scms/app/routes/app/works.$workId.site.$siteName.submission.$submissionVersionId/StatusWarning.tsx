import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { formatDate, ui } from '@curvenote/scms-core';

type NextStep =
  | { kind: 'act'; title: string; message: string; action: ReactNode }
  | { kind: 'sent'; versionNumber: number; sentAt: string; href: string };

export type StatusWarningProps = {
  title: string;
  label: string;
  requestedAt: string | null;
  note: string | null;
  nextStep: NextStep;
};

export function StatusWarning({ title, label, requestedAt, note, nextStep }: StatusWarningProps) {
  return (
    <div className="mt-6 space-y-3">
      <div role="status" className="overflow-hidden rounded-md border">
        <div className="flex flex-wrap gap-2 items-center px-4 py-2 text-sm bg-muted/50">
          <span className="font-medium">{title}</span>
          {requestedAt && (
            <span className="text-muted-foreground">· {formatDate(requestedAt)}</span>
          )}
          {label !== title && (
            <span className="px-2 text-xs font-medium rounded-full border border-warning bg-warning/10">
              {label}
            </span>
          )}
        </div>
        {note && <p className="px-4 py-3 text-sm whitespace-pre-line border-t">{note}</p>}
      </div>
      <NextStepBox nextStep={nextStep} />
    </div>
  );
}

type NextStepBoxProps = { nextStep: NextStep };

function NextStepBox({ nextStep }: NextStepBoxProps) {
  if (nextStep.kind === 'sent') {
    return (
      <div className="flex flex-wrap gap-4 justify-between items-center p-4 rounded-md border">
        <div className="space-y-0.5 text-sm">
          <p className="font-medium">You sent version {nextStep.versionNumber}</p>
          <p className="text-muted-foreground">{formatDate(nextStep.sentAt)}</p>
        </div>
        <ui.Button asChild variant="outline">
          <Link to={nextStep.href}>See version {nextStep.versionNumber}</Link>
        </ui.Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-4 justify-between items-center p-4 rounded-md border border-warning">
      <div className="space-y-0.5 min-w-0 text-sm">
        <p className="font-medium">{nextStep.title}</p>
        <p className="text-muted-foreground">{nextStep.message}</p>
      </div>
      {nextStep.action}
    </div>
  );
}
