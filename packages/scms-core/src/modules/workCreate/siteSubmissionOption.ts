import { FileUp } from 'lucide-react';
import type { WorkCreateOption } from '../extensions/types.js';
import { scopes } from '../../scopes.js';

export function siteSubmissionStartPath(siteName: string): string {
  return `/app/works/new/site/${siteName}`;
}

export function siteSubmissionMetadataKey(siteName: string): string {
  return siteName;
}

type SiteSubmissionOptionArgs = {
  id: string;
  label: string;
  description: string;
  siteName: string;
  order?: number;
  /** Scopes the user needs on top of creating a work and uploading its files, such as the extension's own feature scope. */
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
    scopes: [scopes.work.create, scopes.app.works.upload, ...extraScopes],
  };
}
