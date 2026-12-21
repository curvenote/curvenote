import { useFetcher } from 'react-router';
import { searchUserOptions, ui } from '@curvenote/scms-core';
import { useRef, useState, useEffect } from 'react';
import type { GeneralError } from '@curvenote/scms-core';
import { Label } from '@curvenote/design/label';
import { Spinner } from '@curvenote/design/spinner';

export function WorkRolesForm({
  submitAction,
  onSuccess,
}: {
  submitAction?: string;
  onSuccess?: () => void;
} = {}) {
  const form = useRef<HTMLFormElement>(null);
  const fetcher = useFetcher<{
    message?: string;
    error?: string | GeneralError;
    info?: string;
  }>();
  const [selectedUser, setSelectedUser] = useState<string>('');
  const [selectedRole, setSelectedRole] = useState<string>('CONTRIBUTOR');

  // Handle toast notifications
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data) {
      if (fetcher.data.error) {
        let errorMessage: string;
        if (typeof fetcher.data.error === 'string') {
          errorMessage = fetcher.data.error;
        } else if (
          fetcher.data.error &&
          typeof fetcher.data.error === 'object' &&
          'message' in fetcher.data.error
        ) {
          errorMessage = fetcher.data.error.message;
        } else {
          errorMessage = 'An unknown error occurred';
        }
        ui.toastError(errorMessage);
      } else if (fetcher.data.info) {
        ui.toastSuccess(fetcher.data.info);
        // Reset form on success
        setSelectedUser('');
        setSelectedRole('CONTRIBUTOR');
        form.current?.reset();
        onSuccess?.();
      }
    }
  }, [fetcher.state, fetcher.data, onSuccess]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) {
      ui.toastError('Please select a user');
      return;
    }

    const formData = new FormData();
    formData.append('intent', 'grant');
    formData.append('userId', selectedUser);
    formData.append('role', selectedRole);

    fetcher.submit(formData, { method: 'POST', ...(submitAction && { action: submitAction }) });
  };

  return (
    <form ref={form} className="flex flex-col gap-4" onSubmit={handleSubmit}>
      <div className="flex items-center gap-2">
        <h3 className="font-medium text-base">Add New User</h3>
      </div>

      {/* Single row layout on md+ breakpoints */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end">
        <div className="flex-1">
          <Label className="mb-2">Search User</Label>
          <ui.AsyncComboBox
            boxed
            value={selectedUser}
            onValueChange={setSelectedUser}
            onSearch={searchUserOptions}
            placeholder="Select a user..."
            searchPlaceholder="Search users by name or email..."
            emptyMessage="No users found. Try searching with at least 3 characters."
            loadingMessage="Searching users..."
            minSearchLength={3}
            disabled={fetcher.state === 'submitting'}
          />
        </div>

        <div className="flex-none md:min-w-[200px]">
          <Label htmlFor="invite.role" className="mb-2">
            Role
          </Label>
          <ui.Select
            value={selectedRole}
            onValueChange={setSelectedRole}
            disabled={fetcher.state === 'submitting'}
          >
            <ui.SelectTrigger id="invite.role" className="w-full h-9">
              <ui.SelectValue />
            </ui.SelectTrigger>
            <ui.SelectContent>
              <ui.SelectItem value="OWNER">Owner</ui.SelectItem>
              <ui.SelectItem value="CONTRIBUTOR">Contributor</ui.SelectItem>
              <ui.SelectItem value="VIEWER">Viewer</ui.SelectItem>
            </ui.SelectContent>
          </ui.Select>
        </div>

        <div className="flex-none">
          <ui.Button type="submit" disabled={fetcher.state === 'submitting' || !selectedUser}>
            {fetcher.state === 'submitting' && <Spinner data-icon="inline-start" />}
            Add User
          </ui.Button>
        </div>
      </div>
    </form>
  );
}
