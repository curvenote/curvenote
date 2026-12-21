import { useEffect } from 'react';
import { useFetcher } from 'react-router';
import { ui } from '@curvenote/scms-core';
import { CROSSREF_MEMBERSHIP_URL, EXAMPLE_OWN_PREFIX, exampleDoi } from './doi.utils.js';
import type { DoiActionData } from './doi.utils.js';
import { normalizePrefix } from '../../backend/crossref/prefix.js';
import { RegistrationMethodPicker } from './RegistrationMethodPicker.js';
import { usePrefixFieldError } from './usePrefixFieldError.js';
import { Input } from '@curvenote/design/input';
import { Spinner } from '@curvenote/design/spinner';

type DoiSetupProps = {
  customPrefixEnabled: boolean;
  curvenotePrefix: string;
};

/**
 * First-time setup. A site with the own-prefix flag registers under its own prefix by default,
 * so it goes straight to the prefix form; every other site picks Curvenote-managed registration.
 */
export function DoiSetup({ customPrefixEnabled, curvenotePrefix }: DoiSetupProps) {
  const fetcher = useFetcher<DoiActionData>();
  const busy = fetcher.state !== 'idle';
  const prefixError = usePrefixFieldError(fetcher);
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data) {
      if (fetcher.data.error && !fetcher.data.field) {
        ui.toastError(fetcher.data.error);
      } else if (fetcher.data.info) {
        ui.toastSuccess(fetcher.data.info);
      }
    }
  }, [fetcher.state, fetcher.data]);

  if (!customPrefixEnabled) {
    const onContinue = () => {
      fetcher.submit({ intent: 'configure-curvenote' }, { method: 'POST' });
    };
    return (
      <ui.Card className="px-6 py-4 gap-4">
        <ui.Badge variant="outline">Not configured</ui.Badge>
        <h2>Set up DOI registration</h2>
        <RegistrationMethodPicker curvenotePrefix={curvenotePrefix} />
        <div className="flex justify-end">
          <ui.Button type="button" onClick={onContinue} disabled={busy}>
            {busy && <Spinner data-icon="inline-start" />}
            Continue
          </ui.Button>
        </div>
      </ui.Card>
    );
  }

  return (
    <ui.Card className="px-6 py-4 gap-4">
      <ui.Badge variant="outline">Not configured</ui.Badge>
      <h2>Connect your organization&apos;s Crossref account</h2>
      <p className="text-sm font-light">
        Uses your organization&apos;s own prefix. Requires a Crossref account.
      </p>
      <fetcher.Form method="POST" className="m-0 space-y-4">
        <input type="hidden" name="intent" value="configure-custom" />
        <div className="space-y-2">
          <label htmlFor="doi-setup-prefix" className="block text-sm font-medium">
            DOI prefix
          </label>
          <Input
            ref={prefixError.inputRef}
            id="doi-setup-prefix"
            name="prefix"
            className="max-w-sm font-mono"
            placeholder="e.g. 10.1234 or 1234"
            onBlur={(e) => {
              e.currentTarget.value =
                normalizePrefix(e.currentTarget.value) ?? e.currentTarget.value;
            }}
            disabled={busy}
            required
            aria-invalid={!!prefixError.error}
            aria-describedby={
              prefixError.error
                ? 'doi-setup-prefix-error doi-setup-prefix-hint doi-setup-prefix-example'
                : 'doi-setup-prefix-hint doi-setup-prefix-example'
            }
          />
          {prefixError.error && (
            <p id="doi-setup-prefix-error" className="text-sm text-destructive">
              {prefixError.error}
            </p>
          )}
          <p id="doi-setup-prefix-hint" className="text-xs text-muted-foreground">
            The DOI prefix assigned to your organization by Crossref.
          </p>
          <p id="doi-setup-prefix-example" className="text-xs text-muted-foreground">
            Your DOIs will look like{' '}
            <span className="font-mono">{exampleDoi(EXAMPLE_OWN_PREFIX)}</span>, with your prefix in
            place of {EXAMPLE_OWN_PREFIX}.
          </p>
        </div>
        <p className="text-sm font-light">
          No Crossref account yet?{' '}
          <a
            className="text-link hover:underline"
            href={CROSSREF_MEMBERSHIP_URL}
            target="_blank"
            rel="noopener noreferrer"
          >
            See Crossref&apos;s member guide
          </a>
        </p>
        <div className="flex justify-end">
          <ui.Button type="submit" disabled={busy}>
            {busy && <Spinner data-icon="inline-start" />}
            Continue
          </ui.Button>
        </div>
      </fetcher.Form>
    </ui.Card>
  );
}
