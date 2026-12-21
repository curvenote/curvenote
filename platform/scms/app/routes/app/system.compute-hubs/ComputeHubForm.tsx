import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';
import {
  cn,
  COMPUTE_HUB_KIND_LABEL,
  ComputeHubHealth,
  ui,
  type ComputeHubDTO,
  type ComputeHubKindValue,
} from '@curvenote/scms-core';
import { Input } from '@curvenote/design/input';
import { Spinner } from '@curvenote/design/spinner';

export type HubResponse = { success?: true; message?: string; error?: { message?: string } };

/** Shows a toast for each answer the fetcher gets, and calls `onSuccess` after a success. */
export function useHubFeedback(
  fetcher: ReturnType<typeof useFetcher<HubResponse>>,
  onSuccess?: () => void,
) {
  useEffect(() => {
    if (fetcher.state !== 'idle' || !fetcher.data) return;
    if (fetcher.data.success) {
      ui.toastSuccess(fetcher.data.message ?? 'Saved');
      onSuccess?.();
    } else if (fetcher.data.error) {
      ui.toastError(fetcher.data.error.message ?? 'Something went wrong');
    }
  }, [fetcher.state, fetcher.data]);
}

function Field({
  name,
  label,
  hint,
  defaultValue,
  placeholder,
  mono,
  required,
  disabled,
  onChange,
}: {
  name: string;
  label: string;
  hint?: string;
  defaultValue?: string | null;
  placeholder?: string;
  mono?: boolean;
  required?: boolean;
  disabled?: boolean;
  onChange?: (value: string) => void;
}) {
  return (
    <ui.Field label={label} hint={hint}>
      {(id, describedBy) => (
        <Input
          id={id}
          name={name}
          aria-describedby={describedBy}
          defaultValue={defaultValue ?? ''}
          placeholder={placeholder}
          className={cn(mono && 'font-mono')}
          required={required}
          disabled={disabled}
          onChange={(e) => onChange?.(e.target.value)}
        />
      )}
    </ui.Field>
  );
}

/** Registers a hub, or edits a registered one: the body of the dialog that does either. */
export function ComputeHubForm({
  hub,
  onDone,
}: {
  hub?: ComputeHubDTO;
  /** After a successful save, and on Cancel */
  onDone: () => void;
}) {
  const fetcher = useFetcher<HubResponse>();
  const [kind, setKind] = useState<ComputeHubKindValue>(hub?.kind ?? 'BINDERHUB');
  const [url, setUrl] = useState(hub?.url ?? '');
  useHubFeedback(fetcher, onDone);

  const busy = fetcher.state !== 'idle';

  return (
    <fetcher.Form method="POST" className="space-y-4">
      <input type="hidden" name="intent" value={hub ? 'update' : 'create'} />
      {hub && <input type="hidden" name="id" value={hub.id} />}
      <input type="hidden" name="kind" value={kind} />

      <div className="grid gap-4 sm:grid-cols-2">
        <ui.Field
          label="Kind"
          hint={
            kind === 'BINDERHUB'
              ? 'Builds each submission’s environment and launches it.'
              : 'A dedicated hub, which a theme uses instead of Binder.'
          }
        >
          {(id, describedBy) => (
            <ui.Select
              value={kind}
              onValueChange={(value) => setKind(value as ComputeHubKindValue)}
              disabled={busy}
            >
              <ui.SelectTrigger id={id} aria-describedby={describedBy} className="w-full">
                <ui.SelectValue />
              </ui.SelectTrigger>
              <ui.SelectContent>
                <ui.SelectItem value="BINDERHUB">{COMPUTE_HUB_KIND_LABEL.BINDERHUB}</ui.SelectItem>
                <ui.SelectItem value="JUPYTERHUB">
                  {COMPUTE_HUB_KIND_LABEL.JUPYTERHUB}
                </ui.SelectItem>
              </ui.SelectContent>
            </ui.Select>
          )}
        </ui.Field>
        <Field
          name="title"
          label="Name"
          defaultValue={hub?.title}
          placeholder={kind === 'BINDERHUB' ? 'Curvenote Binder' : 'Example Hub'}
          hint={
            kind === 'JUPYTERHUB'
              ? 'Shown to readers as they connect, and to site admins choosing a hub.'
              : 'Shown to site admins choosing a hub.'
          }
          required
          disabled={busy}
        />
      </div>

      <Field
        name="url"
        label="URL"
        defaultValue={hub?.url}
        placeholder={
          kind === 'BINDERHUB' ? 'https://binder.example.org/' : 'https://hub.example.org/'
        }
        mono
        required
        disabled={busy}
        onChange={setUrl}
      />
      <ComputeHubHealth kind={kind} url={url.trim()} />

      <Field
        name="description"
        label="Description"
        defaultValue={hub?.description}
        disabled={busy}
      />

      {kind === 'JUPYTERHUB' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field name="icon" label="Icon URL" defaultValue={hub?.icon} mono disabled={busy} />
          <Field
            name="client_proxy_url"
            label="Client proxy URL"
            defaultValue={hub?.client_proxy_url}
            hint="Where readers’ browsers reach the hub, when it isn’t the hub URL."
            mono
            disabled={busy}
          />
          <Field
            name="git_puller_target_path"
            label="git-puller target path"
            defaultValue={hub?.git_puller_target_path}
            hint="Where on the hub git-puller puts the submission’s files."
            disabled={busy}
          />
        </div>
      )}

      <ui.DialogFooter>
        <ui.Button type="button" variant="outline" disabled={busy} onClick={onDone}>
          Cancel
        </ui.Button>
        <ui.Button type="submit" disabled={busy}>
          {busy && <Spinner data-icon="inline-start" />}
          {hub ? 'Save changes' : 'Register hub'}
        </ui.Button>
      </ui.DialogFooter>
    </fetcher.Form>
  );
}
