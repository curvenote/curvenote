import { ExternalLink } from 'lucide-react';
import { ui } from '@curvenote/scms-core';

const NOT_AVAILABLE_YET =
  "This DOI isn't available yet. If it has just been registered, it can take a few minutes.";

type DisabledDoiLinkProps = {
  doi: string;
};

export function DisabledDoiLink({ doi }: DisabledDoiLinkProps) {
  return (
    <ui.SimpleTooltip title={NOT_AVAILABLE_YET} className="max-w-xs text-left">
      <span
        role="link"
        aria-disabled="true"
        tabIndex={0}
        className="inline-flex gap-1 items-center text-sm break-all cursor-not-allowed text-primary/50"
      >
        {doi}
        <ExternalLink className="inline-block w-4 h-4 shrink-0" aria-hidden />
      </span>
    </ui.SimpleTooltip>
  );
}
