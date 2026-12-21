import { useFetcher } from 'react-router';
import { useEffect } from 'react';
import { Plus, PlusCircle } from 'lucide-react';
import { ui, useExpandableForm, cn } from '@curvenote/scms-core';
import type { GeneralError } from '@curvenote/scms-core';
import { Input } from '@curvenote/design/input';
import { Label } from '@curvenote/design/label';
import { Spinner } from '@curvenote/design/spinner';
import { Textarea } from '@curvenote/design/textarea';

export function AddRoleForm() {
  const fetcher = useFetcher<{
    success?: boolean;
    error?: GeneralError | string;
    role?: any;
  }>();

  const { isExpanded, isExiting, expand, handleCancel, formRef, onSubmit } = useExpandableForm(
    fetcher,
    {
      animationDuration: 200,
    },
  );

  const isSubmitting = fetcher.state === 'submitting';

  // Handle form submission success/error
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
      } else if (fetcher.data.success) {
        ui.toastSuccess('Role created successfully');
        // Reset form
        if (formRef.current) {
          formRef.current.reset();
        }
      }
    }
  }, [fetcher.state, fetcher.data, formRef]);

  return (
    <div className="space-y-0">
      {!isExpanded && (
        <div className="flex justify-end">
          <ui.Button onClick={expand} variant="default" disabled={isSubmitting}>
            <PlusCircle className="mr-2 w-4 h-4" />
            Add New Role
          </ui.Button>
        </div>
      )}

      {isExpanded && (
        <ui.Card className="p-6">
          <fetcher.Form
            ref={formRef}
            onSubmit={onSubmit}
            method="post"
            className={cn('space-y-4', isExiting && 'animate-out fade-out duration-200')}
          >
            <input type="hidden" name="intent" value="create" />

            <div className="flex justify-between items-center">
              <div className="text-lg font-semibold">Add New Role</div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <Label htmlFor="name">Name *</Label>
                <Input
                  id="name"
                  name="name"
                  placeholder="special-user"
                  required
                  autoFocus
                  disabled={isSubmitting}
                  className="mt-1"
                />
                <p className="mt-1 text-sm text-muted-foreground">
                  Unique identifier (lowercase, hyphens allowed)
                </p>
              </div>

              <div>
                <Label htmlFor="title">Title *</Label>
                <Input
                  id="title"
                  name="title"
                  placeholder="Special User"
                  required
                  disabled={isSubmitting}
                  className="mt-1"
                />
                <p className="mt-1 text-sm text-muted-foreground">Human-readable display name</p>
              </div>
            </div>

            <div>
              <Label htmlFor="description">Description *</Label>
              <Textarea
                id="description"
                name="description"
                placeholder="Can view and manage compliance reports and user access"
                required
                disabled={isSubmitting}
                className="mt-1"
                rows={3}
              />
            </div>

            <div>
              <Label htmlFor="scopes">Scopes *</Label>
              <Textarea
                id="scopes"
                name="scopes"
                placeholder="app:works:export, app:platform:admin"
                required
                disabled={isSubmitting}
                className="mt-1"
                rows={3}
              />
              <p className="mt-1 text-sm text-muted-foreground">
                Comma-separated list of scopes (e.g., app:works:export, app:platform:admin)
              </p>
            </div>

            <div className="flex gap-2 justify-end">
              <ui.Button type="button" variant="ghost" onClick={handleCancel}>
                Cancel
              </ui.Button>
              <ui.Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Spinner data-icon="inline-start" />}
                <Plus className="mr-2 w-4 h-4" />
                Create Role
              </ui.Button>
            </div>
          </fetcher.Form>
        </ui.Card>
      )}
    </div>
  );
}
