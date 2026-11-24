import { useState } from 'react';
import type { FetcherWithComponents } from 'react-router';
import { ui } from '@curvenote/scms-core';
import { normalizePrefix } from '../../backend/crossref/prefix.js';
import type { SiteDoiConfigDTO } from '../../backend/doi/types.js';
import type { DoiActionData } from './doi.utils.js';
import { resetWhenIdle } from './journal.utils.js';
import { usePrefixFieldError } from './usePrefixFieldError.js';

export type DoiPrefixFormProps = {
  config: SiteDoiConfigDTO;
  journalTitle?: string;
  fetcher: FetcherWithComponents<DoiActionData>;
  onCancel: () => void;
};

/** Owns the prefix draft. The card owns the fetcher, so its success message outlives the form. */
export function DoiPrefixForm({ config, journalTitle, fetcher, onCancel }: DoiPrefixFormProps) {
  const [prefix, setPrefix] = useState(config.prefix);
  const dirty = prefix.trim() !== config.prefix;
  const busy = fetcher.state !== 'idle';
  const prefixError = usePrefixFieldError(fetcher);

  return (
    <fetcher.Form method="POST" className="m-0 space-y-1.5">
      <input type="hidden" name="intent" value="update-prefix" />
      <input type="hidden" name="occ" value={config.occ} />
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="doi-prefix" className="sr-only">
          DOI prefix
        </label>
        <ui.Input
          ref={prefixError.inputRef}
          id="doi-prefix"
          name="prefix"
          autoFocus
          className="w-40 font-mono"
          value={prefix}
          onChange={(e) => setPrefix(e.target.value)}
          onBlur={() => setPrefix(normalizePrefix(prefix) ?? prefix)}
          disabled={busy}
          aria-invalid={!!prefixError.error}
          aria-describedby={prefixError.error ? 'doi-prefix-error' : undefined}
        />
        <ui.StatefulButton type="submit" size="sm" disabled={!dirty} busy={busy} overlayBusy>
          Save
        </ui.StatefulButton>
        <ui.Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={busy}
          onClick={() => {
            resetWhenIdle(fetcher);
            onCancel();
          }}
        >
          Cancel
        </ui.Button>
      </div>
      {prefixError.error && (
        <p id="doi-prefix-error" className="text-sm text-destructive">
          {prefixError.error}
        </p>
      )}
      {journalTitle && (
        <p className="text-xs text-muted-foreground">
          Changing it removes the journal &quot;{journalTitle}&quot;, whose DOI uses this prefix.
        </p>
      )}
    </fetcher.Form>
  );
}
