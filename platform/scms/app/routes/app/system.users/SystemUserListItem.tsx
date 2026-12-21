import { ui, formatDatetime } from '@curvenote/scms-core';
import { Copy } from 'lucide-react';
import { useState, useEffect, useCallback, useId } from 'react';
import { useFetcher } from 'react-router';
import type { SystemRole } from '@curvenote/scms-db';
import type { SystemUserDTO } from './db.server';

interface SystemUserCardProps {
  user: SystemUserDTO;
  currentUserId: string;
}

function CopyableUserID({ userId }: { userId: string }) {
  const [copied, setCopied] = useState(false);

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(userId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy to clipboard:', err);
    }
  };

  return (
    <div className="text-xs text-muted-foreground">
      <span>ID: </span>
      <button
        onClick={copyToClipboard}
        className="inline-flex gap-1 items-center font-mono text-xs transition-colors cursor-pointer hover:text-foreground"
        title={copied ? 'Copied!' : 'Copy user ID'}
      >
        <span>{userId}</span>
        <Copy className="w-3 h-3" />
        {copied && <span>Copied</span>}
      </button>
    </div>
  );
}

function CopyableEmail({ email }: { email: string }) {
  const [copied, setCopied] = useState(false);

  const copyToClipboard = async () => {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy to clipboard:', err);
    }
  };

  return (
    <button
      onClick={copyToClipboard}
      className="inline-flex gap-1 items-center text-sm text-muted-foreground truncate transition-colors cursor-pointer hover:text-foreground"
      title={copied ? 'Copied!' : 'Copy email'}
    >
      <span className="truncate">{email}</span>
      <Copy className="flex-shrink-0 w-3 h-3" />
      {copied && <span className="flex-shrink-0">Copied</span>}
    </button>
  );
}

// Type for action response
type ActionResponse = {
  success?: boolean;
  /** A string, or the route action error shape (the last active admin, 409) */
  error?: string | { type: string; message: string };
  user?: SystemUserDTO;
};

const ROLES_REQUIRING_CONFIRMATION: SystemRole[] = ['ADMIN', 'SERVICE', 'SYSTEM_SERVICE'];

export function SystemUserListItem({ user, currentUserId }: SystemUserCardProps) {
  const fetcher = useFetcher<ActionResponse>();
  const [selectedRole, setSelectedRole] = useState<SystemRole>(user.system_role);
  const [pendingRole, setPendingRole] = useState<SystemRole | null>(null);
  const descriptionId = useId();
  const warningId = useId();

  const isCurrentUser = user.id === currentUserId;
  const isLoading = fetcher.state !== 'idle';

  // Helper function to get display name
  const getDisplayName = useCallback(() => {
    return user.display_name || '<not set>';
  }, [user.display_name]);

  // Get role display name
  const getRoleDisplayName = useCallback((role: string) => {
    switch (role) {
      case 'USER':
        return 'User';
      case 'ADMIN':
        return 'Admin';
      case 'SERVICE':
        return 'Service';
      case 'SYSTEM_SERVICE':
        return 'System service';
      case 'ANON':
        return 'Guest';
      default:
        return role;
    }
  }, []);

  // Handle toast notifications for success/error
  useEffect(() => {
    if (fetcher.data?.success) {
      const userName = getDisplayName();
      const roleName = getRoleDisplayName(selectedRole);
      ui.toastSuccess(`${userName}'s role updated to ${roleName}`);
    }
    if (fetcher.data?.error) {
      const { error } = fetcher.data;
      ui.toastError(typeof error === 'string' ? error : error.message);
      // the change was refused: show the role the user still has
      setSelectedRole(user.system_role);
    }
  }, [fetcher.data, selectedRole, getDisplayName, getRoleDisplayName, user.system_role]);

  const submitRoleChange = (roleValue: SystemRole) => {
    setSelectedRole(roleValue);

    const formData = new FormData();
    formData.append('intent', 'updateSystemRole');
    formData.append('userId', user.id);
    formData.append('systemRole', roleValue);

    fetcher.submit(formData, { method: 'post' });
  };

  const handleRoleChange = (newRole: string) => {
    const roleValue = newRole as SystemRole;

    // No-op when the value hasn't actually changed
    if (roleValue === selectedRole) return;

    // Privileged roles require explicit confirmation before applying
    if (ROLES_REQUIRING_CONFIRMATION.includes(roleValue)) {
      setPendingRole(roleValue);
      return;
    }

    submitRoleChange(roleValue);
  };

  const handleConfirmRoleChange = () => {
    if (pendingRole) {
      submitRoleChange(pendingRole);
    }
    setPendingRole(null);
  };

  const handleCancelRoleChange = () => {
    setPendingRole(null);
  };

  return (
    <div className="flex flex-col gap-1 items-start w-full md:gap-6 md:flex-row">
      {/* Column 1: Main user info (grows to fill space) */}
      <div data-name="card-column-1" className="flex-grow min-w-0">
        <div className="space-y-2">
          {/* Display name - large and prominent */}
          <h3 className="text-lg font-medium text-foreground truncate">
            {getDisplayName()}
            {isCurrentUser && <span className="ml-2 text-sm text-primary">(You)</span>}
          </h3>

          {/* Username with @ prefix */}
          {user.username && <p className="text-sm text-muted-foreground">@{user.username}</p>}

          {/* Email */}
          {user.email && <CopyableEmail email={user.email} />}

          {/* User ID with copy functionality */}
          <CopyableUserID userId={user.id} />

          <div className="text-xs text-muted-foreground">
            Created: {formatDatetime(user.date_created, 'MMM dd, yyyy')} • Modified:{' '}
            {formatDatetime(user.date_modified, 'MMM dd, yyyy')}
          </div>
        </div>
      </div>

      {/* Column 2 - System role form only (fixed width) */}
      <div data-name="card-column-2" className="flex-shrink-0 w-72">
        <div className="space-y-4">
          {/* System role form */}
          <div className="p-3 bg-muted rounded-md border">
            <h4 className="mb-2 text-sm font-medium text-foreground">System Role</h4>

            {isCurrentUser ? (
              <div className="text-sm text-muted-foreground">
                <ui.Badge variant="outline">{getRoleDisplayName(user.system_role)}</ui.Badge>
                <p className="mt-1 text-xs text-muted-foreground">
                  You cannot change your own role
                </p>
              </div>
            ) : (
              <div className="flex gap-2">
                <ui.Select
                  value={selectedRole}
                  onValueChange={handleRoleChange}
                  disabled={isLoading}
                >
                  <ui.SelectTrigger className="w-full">
                    <ui.SelectValue placeholder="Select role" />
                  </ui.SelectTrigger>
                  <ui.SelectContent>
                    <ui.SelectItem value="USER">User</ui.SelectItem>
                    <ui.SelectItem value="ADMIN">Admin</ui.SelectItem>
                    <ui.SelectItem value="SERVICE">Service</ui.SelectItem>
                    <ui.SelectItem value="SYSTEM_SERVICE">System service</ui.SelectItem>
                    <ui.SelectItem value="ANON">Anonymous</ui.SelectItem>
                  </ui.SelectContent>
                </ui.Select>
              </div>
            )}
          </div>
        </div>
      </div>

      <ui.Dialog
        open={pendingRole !== null}
        onOpenChange={(open) => {
          if (!open) handleCancelRoleChange();
        }}
      >
        <ui.DialogContent aria-describedby={`${descriptionId} ${warningId}`}>
          <ui.DialogHeader>
            <ui.DialogTitle>Confirm role change</ui.DialogTitle>
            <ui.DialogDescription id={descriptionId}>
              Are you sure you want to change the system role of "{getDisplayName()}" to{' '}
              <span className="font-medium">
                {pendingRole ? getRoleDisplayName(pendingRole) : ''}
              </span>
              ?
            </ui.DialogDescription>
          </ui.DialogHeader>
          <div id={warningId}>
            <ui.SimpleAlert
              type="warning"
              message={`The ${pendingRole ? getRoleDisplayName(pendingRole) : ''} role grants elevated privileges. Please proceed with caution.`}
            />
          </div>
          <ui.DialogFooter>
            <ui.Button variant="outline" onClick={handleCancelRoleChange}>
              Cancel
            </ui.Button>
            <ui.Button variant="destructive" onClick={handleConfirmRoleChange}>
              Confirm
            </ui.Button>
          </ui.DialogFooter>
        </ui.DialogContent>
      </ui.Dialog>
    </div>
  );
}
