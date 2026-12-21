import { useEffect } from 'react';
import { useFetcher } from 'react-router';
import { ui } from '@curvenote/scms-core';
import { Archive, ArchiveRestore, EllipsisVertical } from 'lucide-react';

type ArchiveResult = { success?: boolean; intent?: string; error?: string };

/** The work's "more actions" menu. Today it only archives or unarchives the work. */
export function WorkActionsMenu({
  workBasePath,
  archived,
}: {
  workBasePath: string;
  archived: boolean;
}) {
  const fetcher = useFetcher<ArchiveResult>();

  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    const { success, intent, error } = fetcher.data;
    if (intent !== 'archive' && intent !== 'unarchive') return;
    if (success) {
      ui.toastSuccess(intent === 'archive' ? 'Work archived' : 'Work unarchived');
    } else {
      ui.toastError(error ?? 'Could not update the work');
    }
  }, [fetcher.state, fetcher.data]);

  const toggleArchived = () => {
    const formData = new FormData();
    formData.append('intent', archived ? 'unarchive' : 'archive');
    fetcher.submit(formData, { method: 'post', action: workBasePath });
  };

  return (
    <ui.Menu>
      <ui.MenuTrigger asChild>
        <ui.Button
          variant="ghost"
          size="icon-lg"
          className="rounded-full"
          aria-label="More actions"
          disabled={fetcher.state !== 'idle'}
        >
          <EllipsisVertical aria-hidden />
        </ui.Button>
      </ui.MenuTrigger>
      <ui.MenuContent align="end" className="w-auto min-w-40">
        <ui.MenuItem onSelect={toggleArchived} className="flex gap-2 items-center">
          {archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
          {archived ? 'Unarchive work' : 'Archive work'}
        </ui.MenuItem>
      </ui.MenuContent>
    </ui.Menu>
  );
}

/** Marks an archived work on its page. My Works shows the icon alone. */
export function ArchivedBadge({ className }: { className?: string }) {
  return (
    <ui.Badge variant="outline" className={className}>
      <Archive className="mr-1 w-3 h-3" aria-hidden />
      Archived
    </ui.Badge>
  );
}
