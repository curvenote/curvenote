import { useFetcher } from 'react-router';
import { useEffect, useId, useState } from 'react';
import { ui } from '@curvenote/scms-core';
import { UserCheck, UserX } from 'lucide-react';
import type { UserDTO } from './db.server';

interface UserToggleDisabledButtonProps {
  user: UserDTO;
}

export function UserToggleDisabledButton({ user }: UserToggleDisabledButtonProps) {
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const descriptionId = useId();
  const warningId = useId();
  const fetcher = useFetcher<{ error?: { message?: string } }>();

  const isDisabled = user.disabled;
  const hasWarning = !isDisabled || user.ready_for_approval;
  const actionText = isDisabled ? 'Enable' : 'Disable';
  const confirmText = isDisabled ? 'enable' : 'disable';
  const isLoading = fetcher.state === 'submitting';

  // A refusal (an admin or the service account, or the last active admin) is a toast
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data?.error) {
      ui.toastError(fetcher.data.error.message ?? `Could not ${confirmText} the user`);
    }
  }, [fetcher.state, fetcher.data, confirmText]);

  const handleToggle = () => {
    fetcher.submit(
      {
        intent: 'toggle-disabled',
        userId: user.id,
        disabled: !isDisabled,
      },
      { method: 'post' },
    );
    setShowConfirmDialog(false);
  };

  return (
    <>
      <ui.Button
        variant="outline"
        size="xs"
        onClick={() => setShowConfirmDialog(true)}
        disabled={isLoading}
        className="text-xs"
      >
        {isDisabled ? <UserCheck className="w-3 h-3 mr-1" /> : <UserX className="w-3 h-3 mr-1" />}
        {isLoading ? 'Processing...' : actionText}
      </ui.Button>

      <ui.Dialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
        <ui.DialogContent
          aria-describedby={hasWarning ? `${descriptionId} ${warningId}` : descriptionId}
        >
          <ui.DialogHeader>
            <ui.DialogTitle>{actionText} User</ui.DialogTitle>
            <ui.DialogDescription id={descriptionId}>
              Are you sure you want to {confirmText} the user "
              {user.display_name || user.email || 'Unknown User'}"?
            </ui.DialogDescription>
          </ui.DialogHeader>
          <div id={warningId} className="space-y-2 empty:hidden">
            {!isDisabled && (
              <ui.SimpleAlert
                type="warning"
                message="Disabling this user will prevent them from accessing any authenticated routes or endpoints."
              />
            )}
            {user.ready_for_approval && (
              <ui.SimpleAlert
                type="warning"
                message="This user's original approval request was rejected. Enabling this user will insert them back into the approval queue. The user will not be notified."
              />
            )}
          </div>
          <ui.DialogFooter>
            <ui.Button variant="outline" onClick={() => setShowConfirmDialog(false)}>
              Cancel
            </ui.Button>
            <ui.Button variant={isDisabled ? 'default' : 'destructive'} onClick={handleToggle}>
              {actionText} User
            </ui.Button>
          </ui.DialogFooter>
        </ui.DialogContent>
      </ui.Dialog>
    </>
  );
}
