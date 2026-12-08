import { FileUp } from 'lucide-react';
import type { WorkCreateOption } from '../extensions/types.js';
import { scopes } from '../../scopes.js';
import { siteSubmissionMetadataKey } from './siteSubmissionMetadataKey.js';

export { siteSubmissionMetadataKey };

export function siteSubmissionStartPath(siteName: string): string {
  return `/app/works/new/site/${siteName}`;
}

type SiteSubmissionOptionArgs = {
  id: string;
  label: string;
  description: string;
  siteName: string;
  order?: number;
  /** Scopes the user needs on top of creating a draft work and uploading its files, such as the extension's own feature scope. */
  scopes?: string[];
};

export function siteSubmissionWorkCreateOption({
  siteName,
  scopes: extraScopes = [],
  ...option
}: SiteSubmissionOptionArgs): WorkCreateOption {
  return {
    ...option,
    icon: FileUp,
    metadataKey: siteSubmissionMetadataKey(siteName),
    startPath: siteSubmissionStartPath(siteName),
    resumePath: `/app/works/:workId/site/${siteName}/resume/:workVersionId`,
    formPathIncludes: `/site/${siteName}/`,
    mode: 'standalone',
    // app:works:create-draft, not work:create, which every USER holds: a migration gave it to
    // every role that held work:create before USER did, so the option reaches the same users
    scopes: [scopes.app.works.createDraft, scopes.app.works.upload, ...extraScopes],
  };
}
