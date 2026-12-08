import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../dialog.js';
import { Button } from '../button.js';
import { LoadingSpinner } from '../../LoadingSpinner.js';
import { formatDistanceToNow } from 'date-fns';
import { ChevronRight, EllipsisVertical, GitBranch, Trash2 } from 'lucide-react';
import { plural } from '../../../utils/plural.js';
import type { DraftWork } from './types.js';
import { VersionTagBadge } from '../VersionTagBadge.js';
import { deleteDraftConfirmation } from './deleteDraftConfirmation.js';
import { draftTitle } from './draftTitle.js';
import { deleteDraftFailure } from './deleteDraftFailure.js';
import { toastError } from '../toast.js';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '../menu.js';
import { capitalize } from '../../../utils/stringReplacements.js';
import { cn } from '../../../utils/cn.js';

/**
 * Props for the ResumeDraftWorkDialog component
 */
interface ResumeDraftWorkDialogProps<T extends DraftWork> {
  isOpen: boolean;
  onClose: () => void;
  onCreateNew: () => void;
  onResume: (draft: T) => void;
  fetchAction: string;
  fetchIntent?: string;
  deleteAction: string;
  deleteIntent?: string;
  deleteAllIntent?: string;
  title?: string;
  description?: React.ReactNode;
  renderItemDetails?: (draft: T) => React.ReactNode;
  objectLabel?: string;
  createButtonLabel?: string;
  resumeButtonLabel?: string;
}

/**
 * Props for DeleteConfirmationDialog
 */
interface DeleteConfirmationDialogProps {
  isOpen: boolean;
  onClose: () => void;
  workId?: string;
  title: string;
  description: string;
  confirmButtonText: string;
  onDeleted: () => void;
  deleteAction: string;
  deleteIntent: string;
  objectLabel: string;
}

/**
 * Delete confirmation dialog component
 * Can be used for single delete or delete-all operations
 */
function DeleteConfirmationDialog({
  isOpen,
  onClose,
  workId,
  title,
  description,
  confirmButtonText,
  onDeleted,
  deleteAction,
  deleteIntent,
  objectLabel,
}: DeleteConfirmationDialogProps) {
  const fetcher = useFetcher();
  const [hasHandledSuccess, setHasHandledSuccess] = useState(false);

  useEffect(() => {
    if (!fetcher.data || typeof fetcher.data !== 'object') {
      return;
    }
    const failure = deleteDraftFailure(fetcher.data, objectLabel);
    if (failure) {
      toastError(failure);
    }
  }, [fetcher.data, objectLabel]);

  const handleDelete = () => {
    setHasHandledSuccess(false);
    const formData = new FormData();
    formData.append('intent', deleteIntent);
    if (workId) {
      formData.append('workId', workId);
    }

    fetcher.submit(formData, {
      method: 'post',
      action: deleteAction,
    });
  };

  // Handle successful deletion
  useEffect(() => {
    if (
      !hasHandledSuccess &&
      fetcher.data &&
      typeof fetcher.data === 'object' &&
      'success' in fetcher.data &&
      (fetcher.data as any).success &&
      fetcher.state === 'idle'
    ) {
      setHasHandledSuccess(true);
      onDeleted();
      onClose();
    }
  }, [fetcher.data, fetcher.state, hasHandledSuccess, onDeleted, onClose]);

  // Reset success handling state when dialog opens/closes
  useEffect(() => {
    if (!isOpen) {
      setHasHandledSuccess(false);
    }
  }, [isOpen]);

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline" disabled={fetcher.state !== 'idle'}>
              Cancel
            </Button>
          </DialogClose>
          <Button variant="destructive" onClick={handleDelete} disabled={fetcher.state !== 'idle'}>
            {fetcher.state !== 'idle' ? 'Deleting' : confirmButtonText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Props for DraftWorkItem
 */
interface DraftWorkItemProps<T extends DraftWork> {
  draft: T;
  onDeleted: () => void;
  onResume: (draft: T) => void;
  renderDetails?: (draft: T) => React.ReactNode;
  deleteAction: string;
  deleteIntent: string;
  resumeButtonLabel?: string;
  objectLabel: string;
}

const ROW_COLUMNS = cn(
  'grid grid-cols-[minmax(0,1fr)_2.5rem] sm:grid-cols-[minmax(0,1fr)_8rem_2.5rem] gap-4 items-center px-4',
);

/**
 * Individual draft work item component
 */
function DraftWorkItem<T extends DraftWork>({
  draft,
  onDeleted,
  onResume,
  renderDetails,
  deleteAction,
  deleteIntent,
  resumeButtonLabel = 'Resume Work',
  objectLabel,
}: DraftWorkItemProps<T>) {
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const title = draftTitle(draft, objectLabel);
  const changedAgo = formatDistanceToNow(new Date(draft.dateModified), { addSuffix: true });

  return (
    <>
      <div className={cn(ROW_COLUMNS, 'py-3')}>
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="flex gap-2 justify-between items-start">
            <Button
              variant="link"
              className="justify-start h-auto min-w-0 text-left whitespace-normal break-words"
              onClick={() => onResume(draft)}
            >
              {title}
            </Button>
            {draft.versionNumber != null && draft.versionNumber > 0 ? (
              <VersionTagBadge
                tag={`v${draft.versionNumber}`}
                titlePrefix="Version"
                icon={GitBranch}
                className="shrink-0"
              />
            ) : null}
          </div>
          {renderDetails && (
            <div className="text-xs text-muted-foreground">{renderDetails(draft)}</div>
          )}
          <div className="text-xs sm:hidden text-muted-foreground">Changed {changedAgo}</div>
        </div>
        <div className="hidden text-xs sm:block text-muted-foreground">{changedAgo}</div>
        <Menu>
          <MenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${title}`}>
              <EllipsisVertical />
            </Button>
          </MenuTrigger>
          <MenuContent align="end" className="z-50 w-56">
            <MenuItem onSelect={() => onResume(draft)} className="flex items-center">
              <ChevronRight className="mr-3 size-4" /> {resumeButtonLabel}
            </MenuItem>
            <MenuSeparator />
            <MenuItem
              onSelect={() => setShowDeleteDialog(true)}
              className="flex items-center group/delete"
            >
              <Trash2 className="mr-3 transition-colors size-4 group-data-[highlighted]/delete:text-destructive" />{' '}
              Delete {objectLabel}
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>

      <DeleteConfirmationDialog
        isOpen={showDeleteDialog}
        onClose={() => setShowDeleteDialog(false)}
        workId={draft.workId}
        {...deleteDraftConfirmation(objectLabel, title)}
        confirmButtonText="Delete Draft"
        onDeleted={onDeleted}
        deleteAction={deleteAction}
        deleteIntent={deleteIntent}
        objectLabel={objectLabel}
      />
    </>
  );
}

/**
 * Props for DraftWorkList
 */
interface DraftWorkListProps<T extends DraftWork> {
  drafts: T[];
  onDeleted: () => void;
  onResume: (draft: T) => void;
  renderDetails?: (draft: T) => React.ReactNode;
  deleteAction: string;
  deleteIntent: string;
  resumeButtonLabel?: string;
  objectLabel: string;
}

/**
 * List of draft works component
 */
function DraftWorkList<T extends DraftWork>({
  drafts,
  onDeleted,
  onResume,
  renderDetails,
  deleteAction,
  deleteIntent,
  resumeButtonLabel,
  objectLabel,
}: DraftWorkListProps<T>) {
  if (drafts.length === 0) {
    return (
      <div className="py-8 text-center text-muted-foreground">
        No draft {plural(`${objectLabel}(s)`, 2)} found.
      </div>
    );
  }

  // Sort drafts by dateModified in descending order (most recent first)
  const sortedDrafts = [...drafts].sort(
    (a, b) => new Date(b.dateModified).getTime() - new Date(a.dateModified).getTime(),
  );

  return (
    <div className="rounded-sm border divide-y">
      <div className={cn(ROW_COLUMNS, 'py-2 text-xs text-muted-foreground bg-muted/50')}>
        <span>{capitalize(objectLabel)}</span>
        <span className="hidden sm:block">Last changed</span>
        <span />
      </div>
      {sortedDrafts.map((draft) => (
        <DraftWorkItem
          key={draft.workId}
          draft={draft}
          onDeleted={onDeleted}
          onResume={onResume}
          renderDetails={renderDetails}
          deleteAction={deleteAction}
          deleteIntent={deleteIntent}
          resumeButtonLabel={resumeButtonLabel}
          objectLabel={objectLabel}
        />
      ))}
    </div>
  );
}

/**
 * Main dialog component for resuming draft works
 * Generic component that can be used for different types of draft works
 */
export function ResumeDraftWorkDialog<T extends DraftWork>({
  isOpen,
  onClose,
  onCreateNew,
  onResume,
  fetchAction,
  fetchIntent = 'get-drafts',
  deleteAction,
  deleteIntent = 'delete-draft',
  deleteAllIntent = 'delete-all-drafts',
  title = 'Resume Previous Work',
  description,
  renderItemDetails,
  objectLabel = 'work',
  createButtonLabel = 'Create New Work',
  resumeButtonLabel = 'Resume Work',
}: ResumeDraftWorkDialogProps<T>) {
  const fetcher = useFetcher<{ drafts: T[] }>();
  const [drafts, setDrafts] = useState<T[]>([]);
  const [showDeleteAllDialog, setShowDeleteAllDialog] = useState(false);

  // Fetch drafts when dialog opens
  useEffect(() => {
    if (isOpen && fetcher.state === 'idle' && !fetcher.data) {
      const formData = new FormData();
      formData.append('intent', fetchIntent);
      fetcher.submit(formData, {
        method: 'post',
        action: fetchAction,
      });
    }
  }, [isOpen, fetcher.state, fetcher.data, fetchAction, fetchIntent]);

  // Update drafts when data is received
  useEffect(() => {
    if (fetcher.data?.drafts) {
      setDrafts(fetcher.data.drafts as T[]);
    }
  }, [fetcher.data]);

  const handleDeleted = () => {
    // Refresh the drafts list after deletion
    const formData = new FormData();
    formData.append('intent', fetchIntent);

    fetcher.submit(formData, {
      method: 'post',
      action: fetchAction,
    });
  };

  const handleResume = (draft: T) => {
    onResume(draft);
    // Do not call onClose(): the parent typically navigates (e.g. to upload), and
    // onClose() often navigates elsewhere (e.g. /app/works); that would override
    // the intended navigation. The dialog unmounts when the parent navigates away.
  };

  const handleCreateNew = () => {
    onCreateNew();
    // Do not call onClose() here: the parent typically submits create-new-draft and
    // navigates to the upload route on success; closing would navigate away (e.g. to
    // My Works) before the response arrives.
  };

  const handleDeleteAll = () => {
    // Show confirmation dialog
    setShowDeleteAllDialog(true);
  };

  const handleDeleteAllConfirmed = () => {
    // Refresh the drafts list after deletion
    const formData = new FormData();
    formData.append('intent', fetchIntent);

    fetcher.submit(formData, {
      method: 'post',
      action: fetchAction,
    });
  };

  const defaultDescription = (
    <>
      You have <span className="font-bold">{drafts.length}</span> unfinished{' '}
      {plural(`${objectLabel}(s)`, drafts.length)}. Click one to carry on, or start a new{' '}
      {objectLabel}.
    </>
  );

  return (
    <>
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent variant="wide">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription asChild>
              <div>{description ?? defaultDescription}</div>
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-96 overflow-y-auto py-4 max-h-[50vh]">
            {fetcher.state === 'loading' || fetcher.state === 'submitting' ? (
              <div className="flex justify-center py-8">
                <LoadingSpinner size={32} color="text-blue-600" thickness={4} />
              </div>
            ) : (
              <DraftWorkList
                drafts={drafts}
                onDeleted={handleDeleted}
                onResume={handleResume}
                renderDetails={renderItemDetails}
                deleteAction={deleteAction}
                deleteIntent={deleteIntent}
                resumeButtonLabel={resumeButtonLabel}
                objectLabel={objectLabel}
              />
            )}
          </div>

          <DialogFooter>
            {drafts.length > 0 && (
              <Button
                variant="ghost"
                className="sm:mr-auto text-muted-foreground group/delete-all"
                onClick={handleDeleteAll}
              >
                <Trash2 className="transition-colors group-hover/delete-all:text-destructive group-focus-visible/delete-all:text-destructive" />
                Delete all drafts
              </Button>
            )}
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button onClick={handleCreateNew}>{createButtonLabel}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmationDialog
        isOpen={showDeleteAllDialog}
        onClose={() => setShowDeleteAllDialog(false)}
        title="Delete All Drafts"
        description={`Are you sure you want to delete all ${drafts.length} draft ${plural(`${objectLabel}(s)`, drafts.length)}? This action cannot be undone.`}
        confirmButtonText={`Delete All ${drafts.length} ${plural('Draft(s)', drafts.length)}`}
        onDeleted={handleDeleteAllConfirmed}
        deleteAction={deleteAction}
        deleteIntent={deleteAllIntent}
        objectLabel={objectLabel}
      />
    </>
  );
}
