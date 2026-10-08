import type { FetcherWithComponents } from 'react-router';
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
  owner: string | null;
  onCurvenotePrefix: boolean;
  fetcher: FetcherWithComponents<DoiActionData>;
};

export function JournalSetupDialog({ open, onOpenChange, ...setup }: JournalSetupDialogProps) {
  return (
    <ui.Dialog open={open} onOpenChange={onOpenChange}>
      <ui.DialogContent className="sm:max-w-xl">
        <ui.DialogHeader>
          <ui.DialogTitle>{setup.journal ? 'Edit journal' : 'Set up journal'}</ui.DialogTitle>
          <ui.DialogDescription>
            {setup.journal ? '' : 'Add one journal to this Site. '}
            Journal details are saved with your DOI settings.
          </ui.DialogDescription>
        </ui.DialogHeader>
        <JournalSetup {...setup} onCancel={() => onOpenChange(false)} />
      </ui.DialogContent>
    </ui.Dialog>
  );
}
