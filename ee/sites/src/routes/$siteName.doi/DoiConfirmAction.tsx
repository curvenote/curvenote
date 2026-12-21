import { useState } from 'react';
import type { FetcherWithComponents } from 'react-router';
import { ui } from '@curvenote/scms-core';
import type { DoiActionData } from './doi.utils.js';
import { Spinner } from '@curvenote/design/spinner';

export type DoiConfirmActionProps = {
  intent: 'unlink-role' | 'reset';
  occ: number;
  confirmTitle: string;
  confirmDescription: string;
  buttonLabel: string;
  confirmVariant: 'default' | 'destructive';
  fetcher: FetcherWithComponents<DoiActionData>;
};

/**
 * A button behind a confirm dialog. It shares the card's fetcher, so whichever card holds it shows
 * the error or the confirmation.
 */
export function DoiConfirmAction({
  intent,
  occ,
  confirmTitle,
  confirmDescription,
  buttonLabel,
  confirmVariant,
  fetcher,
}: DoiConfirmActionProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const busy = fetcher.state !== 'idle';
  const onConfirm = () => {
    setConfirmOpen(false);
    fetcher.submit({ intent, occ }, { method: 'POST' });
  };
  return (
    <>
      <ui.Button
        type="button"
        variant="outline"
        className="ml-auto shrink-0"
        onClick={() => setConfirmOpen(true)}
        disabled={busy}
      >
        {busy && fetcher.formData?.get('intent') === intent && <Spinner data-icon="inline-start" />}
        {buttonLabel}
      </ui.Button>
      <ui.Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <ui.DialogContent>
          <ui.DialogHeader>
            <ui.DialogTitle>{confirmTitle}</ui.DialogTitle>
            <ui.DialogDescription>{confirmDescription}</ui.DialogDescription>
          </ui.DialogHeader>
          <ui.DialogFooter>
            <ui.DialogClose asChild>
              <ui.Button variant="outline">Cancel</ui.Button>
            </ui.DialogClose>
            <ui.Button variant={confirmVariant} onClick={onConfirm}>
              {buttonLabel}
            </ui.Button>
          </ui.DialogFooter>
        </ui.DialogContent>
      </ui.Dialog>
    </>
  );
}
