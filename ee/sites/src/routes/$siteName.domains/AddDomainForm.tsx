import { useState } from 'react';
import { useFetcher } from 'react-router';
import { ui, useExpandableForm, cn } from '@curvenote/scms-core';
import { PlusCircle } from 'lucide-react';
import type { FormError } from '@curvenote/scms-core';
import { Checkbox } from '@curvenote/design/checkbox';
import { Spinner } from '@curvenote/design/spinner';

export function AddDomainForm() {
  const [isDefault, setIsDefault] = useState(false);
  const fetcher = useFetcher<{ error?: FormError }>();
  const { isExpanded, isExiting, expand, handleCancel, formRef, onSubmit } = useExpandableForm(
    fetcher,
    {
      animationDuration: 200,
    },
  );
  const isSubmitting = fetcher.state === 'submitting';

  return (
    <div className="w-full max-w-md">
      {!isExpanded ? (
        <ui.Button variant="default" onClick={expand} className="gap-2">
          <PlusCircle className="w-4 h-4" />
          Add New Domain
        </ui.Button>
      ) : (
        <ui.Card
          className={cn(
            'p-4 duration-200',
            !isExiting ? 'animate-in slide-in-from-top-2' : 'animate-out slide-out-to-top-2',
          )}
        >
          <fetcher.Form
            ref={formRef}
            method="post"
            className="flex flex-col w-full gap-4"
            onSubmit={onSubmit}
          >
            <input type="hidden" name="intent" value="create" />
            <div className="flex items-center gap-2">
              <h3 className="font-medium">Add New Domain</h3>
            </div>
            <div>
              <ui.TextField
                id="hostname"
                name="hostname"
                label="Domain Name"
                placeholder="Enter hostname e.g. example.com"
                required
                autoFocus
                error={fetcher.data?.error?.message}
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="is_default"
                checked={isDefault}
                onCheckedChange={(checked) => setIsDefault(checked as boolean)}
                className="cursor-pointer"
              />
              <label htmlFor="is_default" className="text-sm cursor-pointer text-muted-foreground">
                Make this the default domain
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <input type="hidden" name="is_default" value={isDefault.toString()} />
              <ui.Button type="button" variant="ghost" onClick={handleCancel}>
                Cancel
              </ui.Button>
              <ui.Button type="submit" disabled={isSubmitting}>
                {isSubmitting && <Spinner data-icon="inline-start" />}
                Save
              </ui.Button>
            </div>
          </fetcher.Form>
        </ui.Card>
      )}
    </div>
  );
}
