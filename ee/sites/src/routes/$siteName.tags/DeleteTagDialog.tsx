import { useEffect, useRef, useState } from 'react';
import { useFetcher } from 'react-router';
import { ui } from '@curvenote/scms-core';
import type { TagCatalogRow } from './types.js';
import {
  getDeleteDialogAlertError,
  getDeleteTagDescription,
  getFetcherErrorParts,
  getTagDialogIdleAction,
  resolveTagCatalogOutcome,
  type TagCatalogFetcherData,
} from './tags.utils.js';

type DeleteTagDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tag: TagCatalogRow;
};

export function DeleteTagDialog({ open, onOpenChange, tag }: DeleteTagDialogProps) {
  const fetcher = useFetcher<TagCatalogFetcherData>({ key: `delete-tag:${tag.id}` });
  const [awaitingResult, setAwaitingResult] = useState(false);
  const [submittedThisOpen, setSubmittedThisOpen] = useState(false);
  const prevFetcherState = useRef(fetcher.state);
  const isSubmitting = fetcher.state !== 'idle';
  const alertError = getDeleteDialogAlertError({
    submittedThisOpen,
    isSubmitting,
    fetcherMessage: getFetcherErrorParts(fetcher.data).message,
  });

  useEffect(() => {
    const action = getTagDialogIdleAction({
      awaitingResult,
      prevFetcherState: prevFetcherState.current,
      currentFetcherState: fetcher.state,
      outcome: resolveTagCatalogOutcome(fetcher.data),
    });
    prevFetcherState.current = fetcher.state;
    if (!action) {
      return;
    }
    if (action.clearAwaiting) {
      setAwaitingResult(false);
    }
    if (action.closeDialog) {
      onOpenChange(false);
    }
  }, [awaitingResult, fetcher.data, fetcher.state, onOpenChange]);

  const handleConfirm = () => {
    setSubmittedThisOpen(true);
    setAwaitingResult(true);
    const formData = new FormData();
    formData.set('intent', 'delete-tag');
    formData.set('tagId', tag.id);
    fetcher.submit(formData, { method: 'post' });
  };

  return (
    <ui.Dialog open={open} onOpenChange={onOpenChange}>
      <ui.DialogContent>
        <ui.DialogHeader>
          <ui.DialogTitle>Delete tag</ui.DialogTitle>
          <ui.DialogDescription>
            {getDeleteTagDescription({ label: tag.label, submissionCount: tag.submission_count })}
          </ui.DialogDescription>
        </ui.DialogHeader>
        {alertError ? <ui.SimpleAlert type="error" message={alertError} size="compact" /> : null}
        <ui.DialogFooter>
          <ui.DialogClose asChild>
            <ui.Button type="button" variant="outline" disabled={isSubmitting}>
              Cancel
            </ui.Button>
          </ui.DialogClose>
          <ui.Button
            type="button"
            variant="destructive"
            onClick={handleConfirm}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Deleting...' : 'Delete tag'}
          </ui.Button>
        </ui.DialogFooter>
      </ui.DialogContent>
    </ui.Dialog>
  );
}
