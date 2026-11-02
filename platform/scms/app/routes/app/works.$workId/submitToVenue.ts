import {
  buildWorkVersionNumberByIdMap,
  compareWorkVersionsByDateCreatedDesc,
  siteLogosFromMetadata,
  isUnfinishedVersionStatus,
} from '@curvenote/scms-core';
import type { SubmitToVenue } from './types';

type VersionForSubmit = {
  id: string;
  draft: boolean;
  date_created: string;
  submissionVersions: { status: string; submission: { site: { name: string } } }[];
};

type SiteForSubmit = {
  name: string;
  title: string;
  description: string | null;
  metadata: unknown;
};

export function buildSubmitToVenue(
  versions: VersionForSubmit[],
  sites: SiteForSubmit[],
): SubmitToVenue {
  const latest = [...versions].sort(compareWorkVersionsByDateCreatedDesc).find((v) => !v.draft);
  const submittedSiteNames = new Set(
    (latest?.submissionVersions ?? [])
      .filter((submissionVersion) => !isUnfinishedVersionStatus(submissionVersion.status))
      .map((submissionVersion) => submissionVersion.submission.site.name),
  );
  return {
    version: latest
      ? { id: latest.id, number: buildWorkVersionNumberByIdMap(versions)[latest.id] }
      : null,
    sites: sites.map((site) => ({
      name: site.name,
      title: site.title,
      description: site.description,
      ...siteLogosFromMetadata(site.metadata),
      alreadySubmitted: submittedSiteNames.has(site.name),
    })),
  };
}
