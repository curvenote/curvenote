import { useState } from 'react';
import { Cpu } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import { CurvenoteSupportDialog } from '../../components/ContactCurvenote.js';

/** What the message to support starts with, so they know which site wants compute. */
export function computeRequestMessage(site: { name: string; title: string }) {
  return `We’d like to add a compute package to ${site.title} (${site.name}), so readers can run the code in its submissions.`;
}

/** Shown in place of the Compute page on a site whose plan has no compute. */
export function ComputeUpsell({ site }: { site: { name: string; title: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center border border-dashed border-border">
      <div className="flex justify-center items-center mb-4 border size-11 border-border bg-muted/40">
        <Cpu className="size-5 text-muted-foreground" />
      </div>
      <h2 className="text-base font-semibold">Compute isn’t part of {site.title}’s plan</h2>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">
        With a compute package, readers can run the code in the site’s submissions: run a notebook’s
        cells, rerun a figure and interact with it, or open the submission in Jupyter.
      </p>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">
        To add a compute package to the site’s plan, contact Curvenote support.
      </p>
      <ui.Button type="button" className="mt-5" onClick={() => setOpen(true)}>
        Contact support
      </ui.Button>
      <CurvenoteSupportDialog
        open={open}
        onOpenChange={setOpen}
        title={`Add compute to ${site.title}`}
        prompt="Tell us what readers should be able to do with the code in your submissions, and we’ll get back to you about compute packages."
        defaultMessage={computeRequestMessage(site)}
      />
    </div>
  );
}
