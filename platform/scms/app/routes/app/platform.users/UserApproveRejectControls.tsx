import { ui } from '@curvenote/scms-core';
import type { UserDTO } from './db.server';
import { useCallback, useId, useState } from 'react';
import { useFetcher } from 'react-router';
import { Spinner } from '@curvenote/design/spinner';

interface UserApproveRejectControlsProps {
  user: UserDTO;
}

export function UserApproveRejectControls({ user }: UserApproveRejectControlsProps) {
  const fetcher = useFetcher();
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const descriptionId = useId();
  const warningId = useId();
  const [action, setAction] = useState<'approve' | 'reject' | undefined>(undefined);

  const handleConfirmAction = useCallback(
    (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      console.log('handleConfirmAction', action);
      if (!action) {
        return;
      }

      const formData = new FormData();
      formData.append('intent', `${action}-user`);
      formData.append('userId', user.id);
      fetcher.submit(formData, { method: 'post' });

      setShowConfirmDialog(false);
      setAction(undefined);
    },
    [action, user.id],
  );

  const handleApprove = () => {
    setAction('approve');
    setShowConfirmDialog(true);
  };
  const handleReject = useCallback(() => {
    setAction('reject');
    setShowConfirmDialog(true);
  }, []);

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        <ui.Button size="xs" onClick={handleApprove} disabled={fetcher.state !== 'idle'}>
          {fetcher.state !== 'idle' && action === 'approve' && <Spinner data-icon="inline-start" />}
          Approve
        </ui.Button>
        <ui.Button
          variant="destructive"
          size="xs"
          onClick={handleReject}
          disabled={fetcher.state !== 'idle'}
        >
          {fetcher.state !== 'idle' && action === 'reject' && <Spinner data-icon="inline-start" />}
          Reject
        </ui.Button>
      </div>

      <ui.Dialog open={!!showConfirmDialog} onOpenChange={(open) => setShowConfirmDialog(open)}>
        <ui.DialogContent aria-describedby={`${descriptionId} ${warningId}`}>
          <ui.DialogHeader>
            <ui.DialogTitle>{action === 'approve' ? 'Approve' : 'Reject'} User</ui.DialogTitle>
            <ui.DialogDescription id={descriptionId}>
              Are you sure you want to {action === 'approve' ? 'Approve' : 'Reject'} the user "
              {user.display_name || user.email || 'Unknown User'}"?
            </ui.DialogDescription>
          </ui.DialogHeader>
          <div id={warningId} className="space-y-2 empty:hidden">
            {action === 'approve' && (
              <ui.SimpleAlert
                type="warning"
                message="Approving this user will give them access to the application. The user will be notified."
              />
            )}
            {action === 'reject' && (
              <ui.SimpleAlert
                type="warning"
                message="Rejecting this user will prevent them from accessing the application. The user will not be notified."
              />
            )}
          </div>
          <ui.DialogFooter>
            <ui.Button variant="outline" onClick={() => setShowConfirmDialog(false)}>
              Cancel
            </ui.Button>
            <fetcher.Form method="post" onSubmit={handleConfirmAction}>
              <ui.Button
                type="submit"
                disabled={fetcher.state !== 'idle'}
                variant={action === 'approve' ? 'default' : 'destructive'}
              >
                {fetcher.state !== 'idle' && <Spinner data-icon="inline-start" />}
                {action === 'approve' ? 'Approve' : 'Reject'} User
              </ui.Button>
            </fetcher.Form>
          </ui.DialogFooter>
        </ui.DialogContent>
      </ui.Dialog>
    </div>
  );
}
