import { useState } from 'react';
import type { ReactNode } from 'react';
import { RequestHelpDialog, ui } from '@curvenote/scms-core';

type HelpRequest = { title: string; prompt: string };

export function CurvenoteSupportDialog({
  open,
  onOpenChange,
  title,
  prompt,
  description,
  defaultMessage,
  successMessage,
  intent,
  context,
}: HelpRequest & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  description?: string;
  /** Message the form starts with */
  defaultMessage?: string;
  /** Message shown once the request is sent */
  successMessage?: string;
  /** The kind of request, for the help endpoint's subject and routing */
  intent?: string;
  /** Extra context sent with the request */
  context?: Record<string, string>;
}) {
  return (
    <RequestHelpDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      prompt={prompt}
      description={description}
      defaultMessage={defaultMessage}
      successMessage={successMessage}
      intent={intent}
      context={context}
      actionUrl="/app/request-help"
    />
  );
}

export function CurvenoteSupportLink({
  title,
  prompt,
  className = 'underline',
  children = 'Curvenote support',
}: HelpRequest & { className?: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {children}
      </button>
      <CurvenoteSupportDialog open={open} onOpenChange={setOpen} title={title} prompt={prompt} />
    </>
  );
}

export function ContactCurvenote({
  message,
  contactIf,
  title,
  prompt,
}: HelpRequest & { message: string; contactIf: string }) {
  return (
    <ui.SimpleAlert
      type="info"
      size="compact"
      message={
        <>
          {message} Contact <CurvenoteSupportLink title={title} prompt={prompt} /> if {contactIf}.
        </>
      }
    />
  );
}
