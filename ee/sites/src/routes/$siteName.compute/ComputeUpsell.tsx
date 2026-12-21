import { useState } from 'react';
import { Cpu } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import { CurvenoteSupportDialog } from '../../components/ContactCurvenote.js';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@curvenote/design/empty';

type UpsellSite = { title: string; url?: string };
type UpsellUser = { name: string; role: string };

/** The ready-to-send sales request, with the site and requester filled in. */
export function computeRequestMessage(site: UpsellSite, user: UpsellUser) {
  const url = site.url ? ` (${site.url})` : '';
  return `Hi Curvenote team,

I’d like to learn more about adding Compute to ${site.title}.

Site: ${site.title}${url}
My name: ${user.name}
My role: ${user.role}

What we’re hoping to use it for (optional):

Thanks,
${user.name}`;
}

/** Shown in place of the Compute page on a site that compute hasn't been added to. */
export function ComputeUpsell({ site, user }: { site: UpsellSite; user: UpsellUser }) {
  const [open, setOpen] = useState(false);
  return (
    <Empty className="px-6 py-14 border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Cpu />
        </EmptyMedia>
        <EmptyTitle>Let readers run the code behind {site.title}’s research</EmptyTitle>
        <EmptyDescription>
          <div className="space-y-3">
            <div className="text-left">
              <p>With Compute, readers can:</p>
              <ul className="pl-5 mt-1 list-disc">
                <li>Run a notebook’s cells</li>
                <li>Rerun a figure and interact with it</li>
                <li>Open a submission in Jupyter</li>
              </ul>
            </div>
            <p>
              Curvenote hosts and maintains the computing for you. Compute is available as an add-on
              for any plan.
            </p>
          </div>
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <ui.Button type="button" onClick={() => setOpen(true)}>
          Contact sales
        </ui.Button>
      </EmptyContent>
      <CurvenoteSupportDialog
        open={open}
        onOpenChange={setOpen}
        title={`Add Compute to ${site.title}`}
        prompt="Tell us what you’re hoping to use Compute for, or send the message as it is."
        defaultMessage={computeRequestMessage(site, user)}
        successMessage={`Thanks! Our team will be in touch about adding Compute to ${site.title}.`}
        intent="compute-upsell"
        context={{ siteTitle: site.title }}
      />
    </Empty>
  );
}
