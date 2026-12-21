import { Lock } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import { CONTACT_SALES_URL, EXAMPLE_OWN_PREFIX, exampleDoi } from './doi.utils.js';
import { RadioGroup, RadioGroupItem } from '@curvenote/design/radio-group';

/**
 * Shown only to sites without the own-prefix flag: Curvenote-managed is the one choice, and the
 * own prefix is listed locked so the Enterprise option stays visible.
 */
type RegistrationMethodPickerProps = {
  curvenotePrefix: string;
};

export function RegistrationMethodPicker({ curvenotePrefix }: RegistrationMethodPickerProps) {
  return (
    <RadioGroup value="curvenote" className="grid gap-3">
      <label
        htmlFor="doi-method-curvenote"
        className="flex items-start gap-3 p-4 border rounded-sm cursor-pointer border-primary bg-primary/5"
      >
        <RadioGroupItem value="curvenote" id="doi-method-curvenote" className="mt-1" />
        <span className="space-y-1">
          <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
            Use Curvenote-managed registration
            <ui.Badge variant="secondary">Included</ui.Badge>
          </span>
          <span className="block text-sm font-light">
            Uses Curvenote&apos;s prefix. No Crossref account needed.
          </span>
          <span className="block text-xs text-muted-foreground">
            Your DOIs will look like{' '}
            <span className="font-mono">{exampleDoi(curvenotePrefix)}</span>
          </span>
        </span>
      </label>
      {/* Not a radio: a locked option cannot be chosen, so it is not part of the group. */}
      <div className="flex items-start gap-3 p-4 border border-dashed rounded-sm bg-muted">
        <Lock className="w-4 h-4 mt-1 text-muted-foreground" aria-hidden />
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
            Use your own DOI prefix
            <ui.Badge variant="blue">Enterprise</ui.Badge>
          </div>
          <p className="text-sm font-light">Requires a Crossref account.</p>
          <p className="text-xs text-muted-foreground">
            Your DOIs will look like{' '}
            <span className="font-mono">{exampleDoi(EXAMPLE_OWN_PREFIX)}</span>, with your prefix in
            place of {EXAMPLE_OWN_PREFIX}.
          </p>
          <ui.Button asChild variant="outline" size="sm">
            <a href={CONTACT_SALES_URL} target="_blank" rel="noopener noreferrer">
              Upgrade to Enterprise
            </a>
          </ui.Button>
        </div>
      </div>
    </RadioGroup>
  );
}
