import React from 'react';
import { useFetcher } from 'react-router';
import { X } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import { WorkRole } from '@curvenote/scms-db';
import { Badge } from '@curvenote/design/badge';
import { NativeSelect, NativeSelectOption } from '@curvenote/design/native-select';

interface WorkInfoProps {
  work: {
    id: string;
    doi: string | null;
    work_users?: Array<{
      id: string;
      user: {
        id: string;
        display_name: string | null;
        email: string | null;
      };
      role: WorkRole;
    }>;
  };
  users: Array<{
    id: string;
    display_name: string | null;
    email: string | null;
  }>;
}

export function WorkInfo({ work, users }: WorkInfoProps): React.JSX.Element {
  const fetcher = useFetcher<{
    work_users?: Array<{
      id: string;
      user: { id: string; display_name: string | null; email: string | null };
      role: WorkRole;
    }>;
    // A string, or the route action error shape (add-work-user with an empty form)
    error?: string | { type: string; message: string };
  }>();
  const workUsers = fetcher.data?.work_users || work.work_users;

  const handleDeleteUser = (workUserId: string, userName: string | null) => {
    if (!confirm(`Are you sure you want to remove ${userName || 'this user'} from this work?`)) {
      return;
    }

    const formData = new FormData();
    formData.append('formAction', 'remove-work-user');
    formData.append('workUserId', workUserId);
    fetcher.submit(formData, { method: 'post' });
  };

  return (
    <div className="pt-2">
      <div className="text-sm font-medium">Work</div>
      <div className="text-xs text-muted-foreground">ID: {work.id}</div>
      <div className="space-y-1 text-sm">
        <div>DOI: {work.doi}</div>
        {fetcher.data?.error && (
          <div className="p-2 text-sm text-destructive bg-destructive-tint rounded">
            {typeof fetcher.data.error === 'string'
              ? fetcher.data.error
              : fetcher.data.error.message}
          </div>
        )}
        {workUsers && workUsers.length > 0 && (
          <div>
            <div className="font-medium">Users:</div>
            <ul className="list-disc list-inside">
              {workUsers.map((workUser) => {
                const isOwner = workUser.role === WorkRole.OWNER;
                const isOnlyOwner =
                  isOwner && workUsers.filter((wu) => wu.role === WorkRole.OWNER).length === 1;
                const userName = workUser.user.display_name || workUser.user.email;

                return (
                  <li key={workUser.id} className="flex gap-2 items-center text-sm group">
                    <span>{userName}</span>
                    <Badge variant="grey">{workUser.role}</Badge>
                    {!isOnlyOwner && (
                      <ui.Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => handleDeleteUser(workUser.id, userName)}
                        title="Remove user"
                        aria-label={`Remove ${userName}`}
                      >
                        <X />
                      </ui.Button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <fetcher.Form method="post" className="mt-2">
          <input type="hidden" name="formAction" value="add-work-user" />
          <input type="hidden" name="workId" value={work.id} />
          <div className="flex gap-2">
            <NativeSelect name="userId" size="sm" className="flex-1" required>
              <NativeSelectOption value="">Select a user</NativeSelectOption>
              {users.map((user) => (
                <NativeSelectOption key={user.id} value={user.id}>
                  {user.display_name || user.email}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <NativeSelect name="role" size="sm" required>
              <NativeSelectOption value="">Role</NativeSelectOption>
              {Object.values(WorkRole).map((role) => (
                <NativeSelectOption key={role} value={role}>
                  {role}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <ui.Button
              type="submit"
              variant="secondary"
              size="sm"
              disabled={fetcher.state !== 'idle'}
            >
              Add
            </ui.Button>
          </div>
        </fetcher.Form>
      </div>
    </div>
  );
}

export function SiteSelect({
  sites,
  disabled,
  onChange,
}: {
  sites: { id: string; name: string }[];
  disabled: boolean;
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
}) {
  return (
    <div className="w-full max-w-md">
      <NativeSelect className="w-full" name="site_name" disabled={disabled} onChange={onChange}>
        <NativeSelectOption value="">Select a site</NativeSelectOption>
        {sites.map((site) => (
          <NativeSelectOption key={site.id} value={site.name}>
            {site.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}
