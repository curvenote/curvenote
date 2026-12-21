import { useFetcher } from 'react-router';
import { ui } from '@curvenote/scms-core';
import { useEffect, useState } from 'react';
import type { SiteDTO } from '@curvenote/common';
import { Checkbox } from '@curvenote/design/checkbox';
import { Spinner } from '@curvenote/design/spinner';

export function SubmissionSettingsForm({ site }: { site: SiteDTO & { restricted: boolean } }) {
  const fetcher = useFetcher<{ error?: string | { message?: string }; info?: string }>();
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data) {
      const { error } = fetcher.data;
      if (error) {
        ui.toastError(
          typeof error === 'string' ? error : (error.message ?? 'Something went wrong'),
        );
      } else if (fetcher.data.info) {
        ui.toastSuccess(fetcher.data.info);
      }
    }
  }, [fetcher.state, fetcher.data]);
  const [restricted, setRestricted] = useState(site.restricted);
  const dirty = restricted !== site.restricted;

  const handleReset = () => {
    setRestricted(site.restricted);
  };

  return (
    <ui.Card className="px-6 py-4 space-y-4">
      <h2>Submission Settings</h2>
      <p className="text-sm font-light">
        This setting controls who can make submissions to the venue. Private venues are always
        restricted.
      </p>
      <fetcher.Form method="POST" className="m-0 space-y-4">
        <input type="hidden" name="formAction" value="restrict" />
        <div className="flex items-center space-x-6">
          <div className="flex-none">
            <ui.SimpleTooltip
              title={
                site.private
                  ? 'Submissions on private sites are always restricted to users below with submit permissions'
                  : restricted
                    ? 'Removing this restriction means any curvenote user can submit'
                    : 'Restrict submissions to users below with submit permissions'
              }
            >
              <div className="flex items-center space-x-2">
                <Checkbox
                  id="settings.restricted"
                  name="restricted"
                  value="restricted"
                  checked={restricted}
                  disabled={site.private}
                  onCheckedChange={(checked: boolean) => setRestricted(checked)}
                />
                <label
                  htmlFor="settings.restricted"
                  className="text-sm leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                >
                  Restrict Submissions
                </label>
              </div>
            </ui.SimpleTooltip>
          </div>
        </div>
        <div className="flex justify-end space-x-3">
          <ui.Button
            type="button"
            variant="secondary"
            disabled={!dirty || site.private || fetcher.state !== 'idle'}
            onClick={handleReset}
          >
            Reset
          </ui.Button>
          <ui.Button
            variant="default"
            disabled={
              fetcher.state === 'submitting' || site.private || !dirty || fetcher.state !== 'idle'
            }
            type="submit"
          >
            {fetcher.state === 'submitting' && <Spinner data-icon="inline-start" />}
            Save
          </ui.Button>
        </div>
      </fetcher.Form>
    </ui.Card>
  );
}
