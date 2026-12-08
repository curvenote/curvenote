import type { FetcherWithComponents } from 'react-router';
import { InfoIcon } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import type { SiteJournalDTO } from '../../backend/doi/types.js';
import type { DoiActionData } from './doi.utils.js';
import { JournalSetup } from './JournalSetup.js';

type JournalSetupDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  journal: SiteJournalDTO | null;
  locked: boolean;
  prefix: string;
  siteTitle: string;
  onCurvenotePrefix: boolean;
  fetcher: FetcherWithComponents<DoiActionData>;
};

export function JournalSetupDialog({
  open,
  onOpenChange,
  onCurvenotePrefix,
  ...setup
}: JournalSetupDialogProps) {
  let registrant = '';
  if (onCurvenotePrefix) {
    registrant = ", under Curvenote's Crossref prefix";
  }
  return (
    <ui.Dialog open={open} onOpenChange={onOpenChange}>
      <ui.DialogContent className="sm:max-w-xl">
        <ui.DialogHeader>
          <ui.DialogTitle>
            {setup.journal ? 'Edit Crossref journal' : 'Connect your Crossref journal'}
          </ui.DialogTitle>
          <ui.DialogDescription>
            {`${setup.siteTitle} publishes as a journal on Crossref${registrant}. Find it, and new articles will be registered under it.`}
            {onCurvenotePrefix && (
              <>
                {' '}
                <ui.SimpleTooltip
                  title="If you move to your own prefix later, Crossref support has to transfer the journal before you can register new articles in it."
                  side="bottom"
                  className="max-w-xs"
                >
                  <InfoIcon className="inline-block w-4 h-4 align-text-bottom text-muted-foreground" />
                </ui.SimpleTooltip>
              </>
            )}
          </ui.DialogDescription>
        </ui.DialogHeader>
        <JournalSetup
          {...setup}
          onCurvenotePrefix={onCurvenotePrefix}
          onCancel={() => onOpenChange(false)}
        />
      </ui.DialogContent>
    </ui.Dialog>
  );
}
