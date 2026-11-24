import type { MenuContents, MenuSubItem } from '@curvenote/scms-core';
import type { OpenFormDraft, SubmissionWithVersionsAndSite } from './types';
import { scopes, siteLogosFromMetadata } from '@curvenote/scms-core';

export type WorkMenu = {
  baseUrl: string;
  drafting: boolean;
  submissions: SubmissionWithVersionsAndSite[];
  openDrafts: OpenFormDraft[];
  userScopes: string[];
  canReadUsers: boolean;
};

function siteSubmissionItem(
  baseUrl: string,
  site: OpenFormDraft['site'],
  submissionVersionId: string,
): MenuSubItem {
  return {
    label: site.title,
    url: `${baseUrl}/site/${site.name}/submission/${submissionVersionId}`,
    logo: siteLogosFromMetadata(site.metadata).logo,
    siteName: site.name,
  };
}

export function buildMenu({
  baseUrl,
  drafting,
  submissions,
  openDrafts,
  userScopes,
  canReadUsers,
}: WorkMenu) {
  const contents: MenuContents = [
    {
      sectionName: 'Article',
      menus: [],
    },
  ];
  const menus = contents[0].menus;

  if (!drafting) {
    menus.push({
      name: 'work.details',
      label: 'Work Details',
      url: `${baseUrl}/details`,
      end: true,
    });
    menus.push({
      name: 'work.files',
      label: 'Files',
      url: `${baseUrl}/files`,
    });
    if (userScopes.includes(scopes.app.works.checks.feature)) {
      menus.push({
        name: 'work.checks',
        label: 'Checks',
        url: `${baseUrl}/checks`,
      });
    }
    if (canReadUsers) {
      menus.push({
        name: 'work.users',
        label: 'Who can access this?',
        url: `${baseUrl}/users`,
      });
    }
  }

  const submittedMenus = submissions.flatMap((submission) => {
    const latestVersionId = submission.versions[0]?.id;
    if (!latestVersionId) return [];
    return [siteSubmissionItem(baseUrl, submission.site, latestVersionId)];
  });
  const draftMenus = openDrafts.map(({ site, submissionVersionId }) => ({
    ...siteSubmissionItem(baseUrl, site, submissionVersionId),
    badge: 'Draft',
  }));
  const submissionMenus = [...submittedMenus, ...draftMenus];

  if (submissionMenus.length > 0) {
    menus.push({
      name: 'work.submissions',
      label: 'Submissions',
      url: submissionMenus[0].url,
      subMenus: submissionMenus,
    });
  }

  return contents;
}
