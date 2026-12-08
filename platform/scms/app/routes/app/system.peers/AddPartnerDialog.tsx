import { useFetcher } from 'react-router';
import type { PeerIntegration } from '@curvenote/scms-peer';
import { ui } from '@curvenote/scms-core';
import type { ActionResult } from './describeOutcome';
import { DIRECTIONS } from './directions';
import { useResultToasts } from './useResultToasts';

type AddPartnerFormProps = { integration: PeerIntegration; onDone: () => void };

function AddPartnerForm({ integration, onDone }: AddPartnerFormProps) {
  const fetcher = useFetcher<ActionResult>();
  const busy = fetcher.state !== 'idle';
  useResultToasts(fetcher, onDone);

  return (
    <fetcher.Form method="post" className="space-y-5">
      <input type="hidden" name="intent" value="add" />
      <input type="hidden" name="integration" value={integration} />
      <div className="space-y-1.5">
        <ui.Label htmlFor="peer-origin">Origin</ui.Label>
        <ui.Input
          id="peer-origin"
          name="origin"
          placeholder="https://partner.example"
          required
          autoFocus
          disabled={busy}
          className="font-mono text-xs"
        />
        <p className="text-xs text-muted-foreground">
          Scheme and host only, no path. Their admin gives you this.
        </p>
      </div>
      <ui.DialogFooter>
        <ui.Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </ui.Button>
        <ui.StatefulButton type="submit" busy={busy} overlayBusy disabled={busy}>
          Add peer
        </ui.StatefulButton>
      </ui.DialogFooter>
    </fetcher.Form>
  );
}

type AddPartnerDialogProps = { integration: PeerIntegration | null; onClose: () => void };

export function AddPartnerDialog({ integration, onClose }: AddPartnerDialogProps) {
  return (
    <ui.Dialog
      open={integration !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <ui.DialogContent>
        {integration && (
          <>
            <ui.DialogHeader>
              <ui.DialogTitle>{DIRECTIONS[integration].addTitle}</ui.DialogTitle>
              <ui.DialogDescription>
                It starts as inactive. Activate it once their admin has added this SCMS.
              </ui.DialogDescription>
            </ui.DialogHeader>
            <AddPartnerForm integration={integration} onDone={onClose} />
          </>
        )}
      </ui.DialogContent>
    </ui.Dialog>
  );
}
