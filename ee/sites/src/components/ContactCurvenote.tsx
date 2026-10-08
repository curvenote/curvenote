import { useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router';
import { RequestHelpDialog, ui } from '@curvenote/scms-core';

type HelpRequest = { title: string; prompt: string };

export function CurvenoteSupportDialog({
  open,
  onOpenChange,
  title,
  prompt,
  description,
}: HelpRequest & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  description?: string;
}) {
  const location = useLocation();
  return (
    <RequestHelpDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      prompt={prompt}
      description={description}
      actionUrl="/app/request-help"
      currentPage={`${location.pathname}${location.search}${location.hash}`}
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
