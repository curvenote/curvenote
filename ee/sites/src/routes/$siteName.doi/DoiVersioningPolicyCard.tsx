import { ExternalLink } from 'lucide-react';
import { ui } from '@curvenote/scms-core';
import { DOI_VERSIONING_DOCS_URL } from './doi.utils.js';

/** Read-only: every DOI resolves to the latest published version of its Work. */
export function DoiVersioningPolicyCard() {
  return (
    <ui.Card className="px-6 py-4 space-y-2">
      <h2>Versioning policy</h2>
      <p className="text-sm font-light">
        Each DOI points to the latest published version of the Work.{' '}
        <a
          className="inline-flex gap-1 items-center text-primary hover:underline"
          href={DOI_VERSIONING_DOCS_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          Learn more
          <ExternalLink className="w-3.5 h-3.5" aria-hidden />
        </a>
      </p>
    </ui.Card>
  );
}
